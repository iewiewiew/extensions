//! Markdown 长图：把当前 Markdown 导出成 1080 宽的手机阅读长图。
//!
//! 分工：插件（wasm）读文件、解析 Markdown、内联图片、拼装 PNG；页面（沙箱 WebView）
//! 排版量高、按 3x 分片光栅化，最后用 IDE 的保存对话框落盘。页面没有网络与 IDE API，
//! 所有字节都走 `post_view_message` / `openidea.postMessage` 往返。

mod assets;
mod md;
mod png;

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use openidea_plugin::views::{View, ViewEvent, Viewport, Views};
use openidea_plugin::{host, register_plugin, Error, Invocation, NotificationLevel, Plugin};
use serde_json::{json, Value};

const VIEW: &str = "long-image";
const TITLE: &str = "Markdown 长图";
/// 单条消息里 base64 的字符上限。
const CHUNK: usize = 180_000;
/// 单张长图最多 800 片，每片 999 设备像素。
const MAX_SLICES: u32 = 800;
const MAX_HEIGHT: u32 = MAX_SLICES * 999;

#[derive(Default)]
pub struct LongImage {
    /// 页面已加载并报到过；没报到时把文档挂起，等 `ready` 再发。
    ready: bool,
    pending: Option<Value>,
    export: Option<Export>,
    seq: u64,
}

struct Export {
    id: String,
    width: u32,
    height: u32,
    slices: u32,
    next: u32,
    png: png::Stream,
    /// 当前分片已确认的数据块数及解码后的 PNG 字节。
    received: u32,
    buffer: Vec<u8>,
}

impl Plugin for LongImage {
    fn run_command(&mut self, id: &str, ctx: &Invocation, _arg: Option<&str>) -> Result<Option<String>, Error> {
        match id {
            "export" => self.command_export(ctx),
            other => Err(Error::NotFound(format!("command {other}"))),
        }
    }
}

impl Views for LongImage {
    fn render(
        &mut self,
        _view: &str,
        _viewport: Option<Viewport>,
        _ctx: &Invocation,
    ) -> Result<View, Error> {
        // 这个视图是 web 页面，渲染全部在页面里完成。
        Ok(View::message("长图由页面渲染"))
    }

    fn handle(&mut self, view: &str, event: ViewEvent, _ctx: &Invocation) -> Result<(), Error> {
        if view != VIEW {
            return Ok(());
        }
        if event.closed() {
            self.ready = false;
            self.pending = None;
            self.export = None;
        } else if let ViewEvent::Message(text) = event {
            return self.on_message(&text);
        }
        Ok(())
    }
}

impl LongImage {
    fn command_export(&mut self, ctx: &Invocation) -> Result<Option<String>, Error> {
        // 项目树命令显式传入选中的路径，即使窗口里还打开着另一篇 Markdown。
        let selected = ctx.selected_paths();
        let payload = match selected.as_slice() {
            [] => {
                let path = ctx.editor().map(|editor| editor.path()).filter(|path| is_markdown(path))
                    .ok_or_else(|| Error::Failed("请先打开或在项目树中选择一个 Markdown 文件，再导出长图。".into()))?;
                self.prepare_document(&path)?
            }
            [path] if is_markdown(path) => self.prepare_document(path)?,
            [path] => json!({
                "op": "notice",
                "title": "文件类型不支持",
                "message": format!("「{}」无法导出为长图。请选择 Markdown 文件（.md、.markdown 或 .mkd）。", file_name(path)),
            }),
            _ => json!({
                "op": "notice",
                "title": "请选择一个文件",
                "message": "每次可导出一个 Markdown 文件（.md、.markdown 或 .mkd）。",
            }),
        };
        self.pending = Some(payload);
        self.export = None;
        host::reveal_view(VIEW)?;
        if self.ready {
            self.flush_pending()?;
        }
        Ok(None)
    }

    fn prepare_document(&mut self, path: &str) -> Result<Value, Error> {
        let project = host::project_of(path).ok_or_else(|| {
            Error::Failed("只支持项目内的文件：先在 OpenIDEA 里打开这个文件所在的文件夹".into())
        })?;
        // project_read 会用编辑器里的未保存内容覆盖磁盘内容。
        let text = project.read_file(path).map_err(|e| Error::Failed(format!("读取 {path} 失败：{e}")))?;
        if text.trim().is_empty() {
            return Err(Error::Failed("这个 Markdown 是空的".into()));
        }

        let mut images = assets::Images::new(path, &project);
        let body = md::to_html(&text, &mut |url| images.resolve(url));
        let skipped: Vec<Value> = images
            .skipped
            .iter()
            .map(|s| json!({ "url": s.url, "reason": s.reason }))
            .collect();

        self.seq += 1;
        let id = format!("e{}", self.seq);
        Ok(json!({
            "op": "doc",
            "id": id,
            "name": file_stem(path),
            "html": body,
            "skipped": skipped,
            "maxSlices": MAX_SLICES,
        }))
    }

    fn flush_pending(&mut self) -> Result<(), Error> {
        if let Some(payload) = self.pending.take() {
            send(payload)?;
        }
        Ok(())
    }

    fn on_message(&mut self, text: &str) -> Result<(), Error> {
        let value: Value = match serde_json::from_str(text) {
            Ok(v) => v,
            Err(_) => return Ok(()),
        };
        match str_of(&value, "op") {
            Some("ready") => {
                self.ready = true;
                self.flush_pending()?;
            }
            Some("begin") => self.on_begin(&value)?,
            Some("chunk") => self.on_chunk(&value)?,
            Some("slice") => self.on_slice(&value)?,
            Some("done") => self.on_done(&value)?,
            Some("saved") => self.on_saved(&value)?,
            Some("oversize") => {
                let slices = u32_of(&value, "slices").unwrap_or(0);
                let parts = u32_of(&value, "parts").unwrap_or(0).max(1);
                host::notify(
                    NotificationLevel::Info,
                    TITLE,
                    &format!("文档有 {slices} 片（上限 {MAX_SLICES}），面板给出 {parts} 篇的拆分方案"),
                );
            }
            Some("error") => {
                let message = str_of(&value, "message").unwrap_or("页面渲染失败");
                self.export = None;
                self.pending = None;
                host::notify(NotificationLevel::Error, TITLE, &format!("导出失败：{message}"));
            }
            _ => {}
        }
        Ok(())
    }

    fn on_begin(&mut self, value: &Value) -> Result<(), Error> {
        if self.export.is_some() {
            return Ok(());
        }
        let width = u32_of(value, "width").unwrap_or(0);
        let height = u32_of(value, "height").unwrap_or(0);
        let slices = u32_of(value, "slices").unwrap_or(0);
        if width == 0 || height == 0 || slices == 0 {
            return self.abort("页面上报的尺寸无效");
        }
        if width > 8_192 || height > MAX_HEIGHT || slices > MAX_SLICES {
            return self.abort(&format!(
                "文档太长：{slices} 片（上限 {MAX_SLICES} 片），请按面板里的拆篇方案分次导出"
            ));
        }
        let id = str_of(value, "id").unwrap_or_default().to_string();
        self.export = Some(Export {
            id,
            width,
            height,
            slices,
            next: 0,
            png: png::Stream::new(width, height),
            received: 0,
            buffer: Vec::new(),
        });
        send(json!({ "op": "ack", "id": value["id"], "step": "begin" }))
    }

    fn on_chunk(&mut self, value: &Value) -> Result<(), Error> {
        let Some(export) = self.export.as_mut() else { return Ok(()) };
        if str_of(value, "id") != Some(export.id.as_str()) {
            return Ok(());
        }
        if u32_of(value, "index").unwrap_or(u32::MAX) != export.next {
            return Ok(());
        }
        let Some(part) = u32_of(value, "part") else {
            return self.abort("分片数据缺少块编号");
        };
        let received = export.received;
        let slice_number = export.next + 1;
        if part > received {
            return self.abort(&format!("第 {slice_number} 片缺少第 {} 块数据", received + 1));
        }
        if part == received {
            let Some(data) = str_of(value, "data").filter(|data| !data.is_empty() && data.len() <= CHUNK) else {
                return self.abort("分片数据块为空或超出大小限制");
            };
            let bytes = match STANDARD.decode(data) {
                Ok(bytes) => bytes,
                Err(error) => return self.abort(&format!("第 {slice_number} 片第 {} 块 Base64 无效：{error}", part + 1)),
            };
            if export.buffer.len() + bytes.len() > 18 * 1024 * 1024 {
                return self.abort("单片数据超出大小限制");
            }
            export.buffer.extend_from_slice(&bytes);
            export.received += 1;
        }
        send(json!({
            "op": "ack", "id": export.id, "step": "chunk",
            "index": export.next, "part": part,
        }))
    }

    fn on_slice(&mut self, value: &Value) -> Result<(), Error> {
        let Some(export) = self.export.as_mut() else { return Ok(()) };
        if str_of(value, "id") != Some(export.id.as_str()) {
            return Ok(());
        }
        let index = u32_of(value, "index").unwrap_or(u32::MAX);
        if index != export.next {
            return Ok(());
        }
        if export.received == 0 || u32_of(value, "parts") != Some(export.received) {
            return self.abort(&format!("第 {} 片数据没有收齐", index + 1));
        }
        let (width, height, rgb) = match png::decode_rgb(&export.buffer) {
            Ok(image) => image,
            Err(error) => return self.abort(&format!("第 {} 片 PNG 解码失败：{error}", index + 1)),
        };
        if width != export.width {
            return self.abort("分片宽度和整张图不一致");
        }
        if u32_of(value, "height") != Some(height) {
            return self.abort(&format!("第 {} 片的 PNG 高度与页面上报的高度不一致", index + 1));
        }
        if let Err(error) = export.png.push_rgb(&rgb) {
            return self.abort(&format!("写入第 {} 片失败：{error}", index + 1));
        }
        export.next += 1;
        export.received = 0;
        export.buffer.clear();

        send(json!({ "op": "ack", "id": export.id, "step": "slice", "index": index }))
    }

    fn on_done(&mut self, value: &Value) -> Result<(), Error> {
        let Some(export) = self.export.as_ref() else { return Ok(()) };
        if str_of(value, "id") != Some(export.id.as_str()) {
            return Ok(());
        }
        if export.next != export.slices || export.png.rows() != export.height {
            return self.abort("分片没有收齐");
        }
        let export = self.export.take().unwrap();
        let png = match export.png.finish() {
            Ok(png) => png,
            Err(error) => {
                return send(json!({ "op": "error", "id": export.id, "message": format!("收尾 PNG 失败：{error}") }));
            }
        };
        // Align non-final blocks to three bytes so only the last block can have Base64 padding.
        let chunks = png.chunks(CHUNK / 4 * 3);
        let parts = chunks.len();
        for (part, bytes) in chunks.enumerate() {
            send(json!({
                "op": "png",
                "id": export.id,
                "part": part,
                "parts": parts,
                "data": STANDARD.encode(bytes),
            }))?;
        }
        Ok(())
    }

    fn on_saved(&mut self, value: &Value) -> Result<(), Error> {
        match str_of(value, "path") {
            Some(path) if !path.is_empty() => {
                host::notify(NotificationLevel::Info, TITLE, &format!("长图已保存：{path}"));
            }
            _ => {
                host::notify(NotificationLevel::Info, TITLE, "已取消保存");
            }
        }
        Ok(())
    }

    fn abort(&mut self, message: &str) -> Result<(), Error> {
        let id = self.export.take().map(|export| export.id);
        host::notify(NotificationLevel::Error, TITLE, message);
        send(json!({ "op": "error", "id": id, "message": message }))
    }
}

fn send(payload: Value) -> Result<(), Error> {
    host::post_view_message(VIEW, &payload.to_string())
}

fn is_markdown(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    lower.ends_with(".md") || lower.ends_with(".markdown") || lower.ends_with(".mkd")
}

fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

fn file_stem(path: &str) -> String {
    let name = file_name(path);
    match name.rfind('.') {
        Some(i) => name[..i].to_string(),
        None => name.to_string(),
    }
}

fn str_of<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value.get(key).and_then(Value::as_str)
}

fn u32_of(value: &Value, key: &str) -> Option<u32> {
    value.get(key).and_then(Value::as_u64).map(|n| n as u32)
}

register_plugin!(LongImage, views);

#[cfg(test)]
mod tests {
    use super::*;
    use openidea_plugin::mock::MockHost;
    use openidea_plugin::views::Views;

    fn last_message(host: &MockHost, op: &str) -> Option<Value> {
        host.view_messages()
            .into_iter()
            .filter(|(view, _)| view == VIEW)
            .filter_map(|(_, text)| serde_json::from_str::<Value>(&text).ok())
            .filter(|value| str_of(value, "op") == Some(op))
            .last()
    }

    #[test]
    fn project_tree_selection_takes_precedence_over_the_editor() {
        let host = MockHost::install().with_capabilities(&["project.read"]);
        host.add_project("/p");
        host.add_file("/p/doc.md", "# 树里选中的文件\n\n正文\n");
        host.open_editor("/p/other.md", "markdown", "# 正在编辑的文件\n", &[]);
        host.select_paths(&["/p/doc.md"]);

        let mut plugin = LongImage::default();
        plugin.run_command("export", &host.invocation(), None).expect("export from the tree");
        plugin
            .handle(VIEW, ViewEvent::Message(r#"{"op":"ready"}"#.into()), &host.invocation())
            .expect("ready");
        let doc = last_message(&host, "doc").expect("doc payload");
        assert!(doc["html"].as_str().unwrap().contains("树里选中的文件"));
    }

    #[test]
    fn project_tree_json_shows_a_hint_without_exporting_the_open_markdown() {
        let host = MockHost::install().with_capabilities(&["project.read"]);
        host.open_editor("/p/doc.md", "markdown", "# 正在编辑的文件\n", &[]);
        host.select_paths(&["/p/data.json"]);

        let mut plugin = LongImage::default();
        plugin.run_command("export", &host.invocation(), None).expect("show a hint");

        assert!(host.revealed_views().iter().any(|view| view == VIEW));
        plugin.handle(VIEW, ViewEvent::Message(r#"{"op":"ready"}"#.into()), &host.invocation()).unwrap();
        let notice = last_message(&host, "notice").expect("unsupported file notice");
        assert_eq!(notice["title"], "文件类型不支持");
        assert!(str_of(&notice, "message").unwrap().contains("data.json"));
        assert!(last_message(&host, "doc").is_none());
    }

    #[test]
    fn reopened_dialog_waits_for_its_own_ready_message() {
        let host = MockHost::install().with_capabilities(&["project.read"]);
        host.add_project("/p");
        host.add_file("/p/doc.md", "# 正文\n");
        host.open_editor("/p/doc.md", "markdown", "# 正文\n", &[]);
        let mut plugin = LongImage::default();
        let invocation = host.invocation();

        plugin.run_command("export", &invocation, None).unwrap();
        plugin.handle(VIEW, ViewEvent::Message(r#"{"op":"ready"}"#.into()), &invocation).unwrap();
        assert_eq!(last_message(&host, "doc").unwrap()["id"], "e1");

        plugin.handle(VIEW, ViewEvent::Other { kind: "closed".into(), data: "{}".into() }, &invocation).unwrap();
        plugin.run_command("export", &invocation, None).unwrap();
        assert_eq!(last_message(&host, "doc").unwrap()["id"], "e1");
        plugin.handle(VIEW, ViewEvent::Message(r#"{"op":"ready"}"#.into()), &invocation).unwrap();
        assert_eq!(last_message(&host, "doc").unwrap()["id"], "e2");
    }

    #[test]
    fn oversized_images_are_reported_with_reason() {
        let host = MockHost::install().with_capabilities(&["project.read"]);
        host.add_project("/p");
        host.add_file_bytes("/p/big.png", &vec![7u8; 5 * 1024 * 1024 + 123]);
        host.add_file("/p/doc.md", "# 标题\n\n![大图](big.png)\n");
        host.open_editor("/p/doc.md", "markdown", "# 标题\n\n![大图](big.png)\n", &[]);

        let mut plugin = LongImage::default();
        plugin.run_command("export", &host.invocation(), None).expect("export");
        plugin
            .handle(VIEW, ViewEvent::Message(r#"{"op":"ready"}"#.into()), &host.invocation())
            .expect("ready");
        let doc = last_message(&host, "doc").expect("doc payload");
        let skipped = doc["skipped"].as_array().expect("skipped list");
        assert_eq!(skipped.len(), 1, "应记录被跳过的图片");
        assert_eq!(skipped[0]["url"], "big.png");
        let reason = skipped[0]["reason"].as_str().unwrap();
        assert!(reason.contains("超过单张上限"), "reason = {reason}");
        assert_eq!(doc["maxSlices"], MAX_SLICES);
    }

    #[test]
    fn oversize_document_gets_a_split_plan_notification() {
        let host = MockHost::install().with_capabilities(&["project.read"]);
        let mut plugin = LongImage::default();
        let oversize = json!({ "op": "oversize", "id": "e1", "slices": 348, "parts": 3 });
        plugin
            .handle(VIEW, ViewEvent::Message(oversize.to_string()), &host.invocation())
            .expect("oversize");
        let body = host
            .notifications()
            .into_iter()
            .map(|n| n.body)
            .collect::<Vec<_>>()
            .join(" | ");
        assert!(body.contains("348"), "notification = {body}");
        assert!(body.contains("3"), "notification = {body}");
    }

    #[test]
    fn exports_a_short_document_end_to_end() {
        let host = MockHost::install().with_capabilities(&["project.read"]);
        host.add_project("/p");
        host.add_file("/p/doc.md", "# 标题\n\n正文 **加粗**。\n");
        host.open_editor("/p/doc.md", "markdown", "# 标题\n\n正文 **加粗**。\n", &[]);

        let mut plugin = LongImage::default();
        plugin.run_command("export", &host.invocation(), None).expect("export");
        assert!(host.revealed_views().iter().any(|view| view == VIEW));
        assert!(last_message(&host, "doc").is_none(), "页面没报到前不该发文档");

        plugin
            .handle(VIEW, ViewEvent::Message(r#"{"op":"ready"}"#.into()), &host.invocation())
            .expect("ready");
        let doc = last_message(&host, "doc").expect("doc payload");
        let html = doc["html"].as_str().unwrap();
        assert!(html.contains("<h1>标题</h1>"));
        assert!(html.contains("<strong>加粗</strong>"));
        assert_eq!(doc["name"], "doc");

        // 页面报到后开始：3×2 的一片
        let mut stream = png::Stream::new(3, 2);
        stream.push_rgb(&[255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9, 9, 9, 9, 9, 9, 9]).expect("rows");
        let slice = stream.finish().expect("png");
        let begin = json!({ "op": "begin", "id": "e1", "width": 3, "height": 2, "slices": 1 });
        plugin.handle(VIEW, ViewEvent::Message(begin.to_string()), &host.invocation()).unwrap();
        assert_eq!(last_message(&host, "ack").unwrap()["step"], "begin");
        for (part, bytes) in [(0, &slice[..1]), (1, &slice[1..]), (1, &slice[1..])] {
            let chunk = json!({
                "op": "chunk", "id": "e1", "index": 0, "part": part,
                "parts": 2, "data": STANDARD.encode(bytes),
            });
            plugin.handle(VIEW, ViewEvent::Message(chunk.to_string()), &host.invocation()).unwrap();
            let chunk_ack = last_message(&host, "ack").unwrap();
            assert_eq!(chunk_ack["step"], "chunk");
            assert_eq!(chunk_ack["part"], part);
        }
        let end = json!({ "op": "slice", "id": "e1", "index": 0, "width": 3, "height": 2, "parts": 2 });
        plugin.handle(VIEW, ViewEvent::Message(end.to_string()), &host.invocation()).unwrap();
        let ack = last_message(&host, "ack").expect("ack");
        assert_eq!(ack["id"], "e1");
        assert_eq!(ack["step"], "slice");
        assert_eq!(ack["index"], 0);
        plugin
            .handle(VIEW, ViewEvent::Message(r#"{"op":"done","id":"e1"}"#.into()), &host.invocation())
            .unwrap();

        let png = last_message(&host, "png").expect("png chunk");
        let data = png["data"].as_str().unwrap();
        let bytes = STANDARD.decode(data).expect("base64");
        let (width, height, rgb) = png::decode_rgb(&bytes).expect("final png");
        assert_eq!((width, height), (3, 2));
        assert_eq!(&rgb[..3], &[255, 0, 0]);

        plugin
            .handle(VIEW, ViewEvent::Message(r#"{"op":"saved","id":"e1","path":"/p/doc.png"}"#.into()), &host.invocation())
            .unwrap();
        assert!(host.notifications().iter().any(|n| n.body.contains("/p/doc.png")));
    }
}
