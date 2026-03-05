//! HTML 文档预处理：剔除脚本、内联本地样式表与图片，其余保持原样交给页面排版。
//!
//! 页面没有网络、也读不到项目文件，所以图片和样式表必须在插件侧变成 `data:` / 内联文本。

use crate::assets::{self, Images};
use openidea_plugin::{Error, Project};

/// 预处理结果：可以交给页面的文档文本，以及被忽略的资源。
pub struct Prepared {
    pub document: String,
    pub skipped: Vec<(String, String)>,
}

// 在交给 WebView 之前处理脚本和本地资源。
pub fn prepare(text: &str, path: &str, project: &Project, images: &mut Images) -> Result<Prepared, Error> {
    let base = assets::parent_dir(path);
    let mut out = String::with_capacity(text.len());
    let mut skipped = Vec::new();
    let bytes = text.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        let Some(open) = text[i..].find('<') else {
            out.push_str(&text[i..]);
            break;
        };
        let open = i + open;
        out.push_str(&text[i..open]);

        let rest = &text[open..];
        let lower = rest.get(..9).map(str::to_ascii_lowercase).unwrap_or_default();

        if lower.starts_with("<!--") {
            let end = text[open..].find("-->").map(|e| open + e + 3).unwrap_or(text.len());
            i = end;
            continue;
        }
        if lower.starts_with("<!") {
            let end = text[open..].find('>').map(|e| open + e + 1).unwrap_or(text.len());
            i = end;
            continue;
        }
        let Some(close) = find_tag_end(text, open) else {
            out.push_str(&text[open..]);
            break;
        };
        let tag = &text[open..close];
        let name = tag_name(tag);

        match name.as_str() {
            "script" | "noscript" => {
                // 整段丢掉（页面的 DOM 插入本来也不会执行脚本，这里是双保险）。
                let end = if name == "script" {
                    find_close(text, close, "script")
                } else {
                    find_close(text, close, "noscript")
                };
                i = end;
            }
            "style" => {
                let body_end = find_close(text, close, "style");
                let inner_start = close;
                let inner_end = body_end.saturating_sub("</style>".len()).max(inner_start);
                let block = &text[open..inner_end];
                out.push_str(&rewrite_css(block, &base, images, &mut skipped));
                out.push_str("</style>");
                i = body_end;
            }
            "link" => {
                let attrs = attributes(tag);
                let rel = attrs.iter().find(|a| a.0 == "rel").map(|a| a.1.to_ascii_lowercase()).unwrap_or_default();
                let href = attrs.iter().find(|a| a.0 == "href").map(|a| a.1.as_str()).unwrap_or_default();
                if rel.contains("stylesheet") && is_local(href) {
                    match read_local(project, &base, href) {
                        Ok(css) => {
                            out.push_str("<style>");
                            out.push_str(&rewrite_css(&css, &base, images, &mut skipped));
                            out.push_str("</style>");
                        }
                        Err(error) => skipped.push((href.to_string(), format!("样式表读取失败：{error}"))),
                    }
                } else if href.starts_with("http://") || href.starts_with("https://") {
                    skipped.push((href.to_string(), "远程样式表不加载（页面没有网络）".into()));
                }
                i = close;
            }
            "img" => {
                let mut attrs = attributes(tag);
                if let Some(src) = attrs.iter().find(|a| a.0 == "src").map(|a| a.1.clone()) {
                    if let Some(data) = images.resolve(&src) {
                        set_attr(&mut attrs, "src", data);
                    } else if src.starts_with("http://") || src.starts_with("https://") {
                        skipped.push((src, "远程图片不加载（页面没有网络）".into()));
                    }
                }
                if let Some(srcset) = attrs.iter().find(|a| a.0 == "srcset").map(|a| a.1.clone()) {
                    if let Some(rewritten) = rewrite_srcset(&srcset, images, &mut skipped) {
                        set_attr(&mut attrs, "srcset", rewritten);
                    }
                }
                out.push_str(&emit_tag("img", &attrs));
                i = close;
            }
            _ => {
                out.push_str(tag);
                i = close;
            }
        }
    }

    Ok(Prepared { document: out, skipped })
}

// 跳过属性引号中的 >，避免提前结束标签。
fn find_tag_end(text: &str, open: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut i = open + 1;
    let mut quote: Option<u8> = None;
    while i < bytes.len() {
        let b = bytes[i];
        match quote {
            Some(q) => {
                if b == q {
                    quote = None;
                }
            }
            None => {
                if b == b'"' || b == b'\'' {
                    quote = Some(b);
                } else if b == b'>' {
                    return Some(i + 1);
                }
            }
        }
        i += 1;
    }
    None
}

// 提取标签名。
fn tag_name(tag: &str) -> String {
    let inner = tag.trim_start_matches('<').trim_start_matches('/');
    inner
        .split(|c: char| c.is_ascii_whitespace() || c == '>' || c == '/')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase()
}

// 查找指定标签的结束位置。
fn find_close(text: &str, from: usize, name: &str) -> usize {
    let hay = &text[from..];
    let needle = format!("</{name}");
    let lower = hay.to_ascii_lowercase();
    match lower.find(&needle) {
        Some(at) => {
            let after = from + at;
            match text[after..].find('>') {
                Some(gt) => after + gt + 1,
                None => text.len(),
            }
        }
        None => text.len(),
    }
}

// 解析标签属性。
fn attributes(tag: &str) -> Vec<(String, String)> {
    let body = tag.trim_start_matches('<');
    let body = body.trim_end_matches('>').trim_end_matches('/');
    let mut name_end = 0;
    for (i, c) in body.char_indices() {
        if c.is_ascii_whitespace() {
            name_end = i;
            break;
        }
        name_end = i + c.len_utf8();
    }
    let rest = &body[name_end..];
    let bytes = rest.as_bytes();
    let mut attrs = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        while i < bytes.len() && (bytes[i].is_ascii_whitespace() || bytes[i] == b'/') {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }
        let start = i;
        while i < bytes.len() && !bytes[i].is_ascii_whitespace() && bytes[i] != b'=' && bytes[i] != b'/' {
            i += 1;
        }
        let name = rest[start..i].to_ascii_lowercase();
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        let mut value = String::new();
        if i < bytes.len() && bytes[i] == b'=' {
            i += 1;
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < bytes.len() && (bytes[i] == b'"' || bytes[i] == b'\'') {
                let q = bytes[i];
                i += 1;
                let vstart = i;
                while i < bytes.len() && bytes[i] != q {
                    i += 1;
                }
                value = rest[vstart..i].to_string();
                i += 1;
            } else {
                let vstart = i;
                while i < bytes.len() && !bytes[i].is_ascii_whitespace() {
                    i += 1;
                }
                value = rest[vstart..i].to_string();
            }
        }
        if !name.is_empty() {
            attrs.push((name, value));
        }
    }
    attrs
}

// 生成处理后的开始标签。
fn emit_tag(name: &str, attrs: &[(String, String)]) -> String {
    let mut tag = String::new();
    tag.push('<');
    tag.push_str(name);
    for (key, value) in attrs {
        tag.push(' ');
        tag.push_str(key);
        tag.push_str("=\"");
        tag.push_str(&value.replace('&', "&amp;").replace('"', "&quot;"));
        tag.push('"');
    }
    tag.push('>');
    tag
}

// 更新或新增一个标签属性。
fn set_attr(attrs: &mut Vec<(String, String)>, key: &str, value: String) {
    if let Some(slot) = attrs.iter_mut().find(|a| a.0 == key) {
        slot.1 = value;
    } else {
        attrs.push((key.to_string(), value));
    }
}

// 判断资源引用是否应按本地路径处理。
fn is_local(url: &str) -> bool {
    let url = url.trim();
    !url.is_empty()
        && !url.starts_with('#')
        && !url.starts_with("data:")
        && !url.starts_with("//")
        && !url.contains("://")
}

// 读取项目内的文本资源。
fn read_local(project: &Project, base: &str, url: &str) -> Result<String, Error> {
    let full = assets::local_path(base, url).ok_or_else(|| Error::Failed(format!("无法解析路径：{url}")))?;
    project.read_file(&full).map_err(|e| Error::Failed(format!("{full}：{e}")))
}

// 按样式表所在目录解析 CSS 图片地址。
fn rewrite_css(css: &str, base: &str, images: &mut Images, skipped: &mut Vec<(String, String)>) -> String {
    let mut out = String::with_capacity(css.len());
    let mut i = 0usize;
    while i < css.len() {
        let rest = &css[i..];
        let is_url = rest.get(..4).is_some_and(|head| head.eq_ignore_ascii_case("url("));
        if is_url {
            let Some(close) = rest.find(')') else { break };
            let mut inner = rest[4..close].trim().to_string();
            if (inner.starts_with('"') && inner.ends_with('"')) || (inner.starts_with('\'') && inner.ends_with('\'')) {
                inner = inner[1..inner.len() - 1].to_string();
            }
            if is_local(&inner) {
                match images.resolve(&inner) {
                    Some(data) => out.push_str(&format!("url({data})")),
                    None => {
                        skipped.push((inner.clone(), "样式里的本地资源无法内联（可能不是图片）".into()));
                        out.push_str(&rest[..close + 1]);
                    }
                }
            } else {
                if inner.starts_with("http://") || inner.starts_with("https://") {
                    skipped.push((inner.clone(), "远程样式资源不加载（页面没有网络）".into()));
                }
                out.push_str(&rest[..close + 1]);
            }
            i += close + 1;
            continue;
        }
        // 按字符前进：CSS 里常有中文（`[alt*="香港乒总"]`），按字节切片会踩到半个字。
        let ch = rest.chars().next().expect("non-empty");
        out.push(ch);
        i += ch.len_utf8();
    }
    let _ = base;
    out
}

// 逐个处理响应式图片候选，并保留尺寸描述符。
fn rewrite_srcset(srcset: &str, images: &mut Images, skipped: &mut Vec<(String, String)>) -> Option<String> {
    let mut parts = Vec::new();
    let mut changed = false;
    for piece in srcset.split(',') {
        let piece = piece.trim();
        if piece.is_empty() {
            continue;
        }
        let mut tokens = piece.splitn(2, char::is_whitespace);
        let url = tokens.next().unwrap_or("").trim();
        let descriptor = tokens.next().unwrap_or("").trim().to_string();
        if let Some(data) = images.resolve(url) {
            changed = true;
            parts.push(if descriptor.is_empty() { data } else { format!("{data} {descriptor}") });
        } else {
            if url.starts_with("http://") || url.starts_with("https://") {
                skipped.push((url.to_string(), "远程图片不加载（页面没有网络）".into()));
            }
            parts.push(piece.to_string());
        }
    }
    if changed {
        Some(parts.join(", "))
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::assets::Images;
    use openidea_plugin::mock::MockHost;
    use openidea_plugin::host;

    // 验证本地资源内联和脚本移除。
    #[test]
    fn inlines_local_assets_and_drops_scripts() {
        let mock = MockHost::install().with_capabilities(&["project.read"]);
        mock.add_project("/p");
        mock.add_file(
            "/p/doc.html",
            "<html><head><link rel=\"stylesheet\" href=\"css/site.css\">\
             <style>.a{background:url(pic/a.png)}</style></head>\
             <body><script>alert(1)</script><img src=\"pic/a.png\">\
             <img src=\"https://example.com/b.png\"></body></html>",
        );
        mock.add_file("/p/css/site.css", ".b{color:red}");
        mock.add_file_bytes("/p/pic/a.png", b"\x89PNG\r\n\x1a\nfake");

        let project = host::project_of("/p").expect("project");
        let mut images = Images::new("/p/doc.html", &project);
        let text = project.read_file("/p/doc.html").expect("read");
        let prepared = prepare(
            &text,
            "/p/doc.html",
            &project,
            &mut images,
        )
        .expect("prepare");

        let doc = prepared.document;
        assert!(!doc.contains("<script"), "脚本应被剔除");
        assert!(doc.contains(".b{color:red}"), "本地样式表应内联：{doc}");
        assert_eq!(doc.matches("data:image/png;base64,").count(), 2, "img 与 css url 都应内联：{doc}");
        assert!(prepared.skipped.iter().any(|(url, _)| url.contains("example.com")), "远程图片应记录");
    }

    // 验证 CSS 中的中文保持完整。
    #[test]
    fn keeps_chinese_inside_css() {
        let mock = MockHost::install().with_capabilities(&["project.read"]);
        mock.add_project("/p");
        mock.add_file(
            "/p/doc.html",
            "<html><head><style>.events img[alt*=\"香港乒总\"]{color:red}\
             .t::before{content:\"提示\"}</style></head><body><p>正文</p></body></html>",
        );
        let project = host::project_of("/p").expect("project");
        let mut images = Images::new("/p/doc.html", &project);
        let text = project.read_file("/p/doc.html").expect("read");
        let prepared = prepare(&text, "/p/doc.html", &project, &mut images).expect("prepare");
        assert!(prepared.document.contains("香港乒总"), "中文选择器应原样保留");
        assert!(prepared.document.contains("提示"), "中文 content 应原样保留");
    }

    /// 把真实文档预处理结果写到 `DOC_OUT`（`DOC_DIR` 为样例目录），用于和浏览器渲染对账。
    #[test]
    #[ignore]
    fn dump_real_sample() {
        // 遍历样例目录收集文件。
        fn walk(dir: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
            if let Ok(entries) = std::fs::read_dir(dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.is_dir() {
                        walk(&path, out);
                    } else {
                        out.push(path);
                    }
                }
            }
        }
        let (Ok(dir), Ok(out), Ok(root)) = (
            std::env::var("DOC_DIR"),
            std::env::var("DOC_OUT"),
            std::env::var("DOC_ROOT"),
        ) else { return };
        let doc = format!("{dir}/annual-review-2026.html");
        let text = std::fs::read_to_string(&doc).expect("read doc");
        let mock = MockHost::install().with_capabilities(&["project.read"]);
        mock.add_project(&root);
        mock.add_file(&doc, &text);
        let mut files = Vec::new();
        walk(&std::path::Path::new(&format!("{root}/src/static")), &mut files);
        for file in files {
            if let (Some(name), Ok(bytes)) = (file.to_str(), std::fs::read(&file)) {
                mock.add_file_bytes(name, &bytes);
            }
        }
        let project = host::project_of(&doc).expect("project");
        let mut images = Images::new(&doc, &project);
        let prepared = prepare(&text, &doc, &project, &mut images).expect("prepare");
        std::fs::write(&out, &prepared.document).expect("write out");
        eprintln!(
            "prepared {} chars, html skipped {}, image skipped {}",
            prepared.document.len(),
            prepared.skipped.len(),
            images.skipped.len(),
        );
    }

    /// 用真实样例回归：`HTML_SAMPLE` 指向一份实际文档时，校验预处理不会 panic。
    #[test]
    #[ignore]
    fn real_sample_preprocesses() {
        let Ok(path) = std::env::var("HTML_SAMPLE") else { return };
        let text = std::fs::read_to_string(path).expect("read sample");
        let mock = MockHost::install().with_capabilities(&["project.read"]);
        mock.add_project("/p");
        mock.add_file("/p/doc.html", &text);
        let project = host::project_of("/p").expect("project");
        let mut images = Images::new("/p/doc.html", &project);
        let prepared = prepare(&text, "/p/doc.html", &project, &mut images).expect("prepare");
        assert!(!prepared.document.contains("<script"), "样例没有脚本，处理后也不该有");
        assert!(prepared.document.contains("香港乒总"), "样式里的中文应保留");
    }

    // 验证跳过远程样式并保留锚点引用。
    #[test]
    fn leaves_remote_stylesheets_and_anchor_urls_alone() {
        let mock = MockHost::install().with_capabilities(&["project.read"]);
        mock.add_project("/p");
        mock.add_file(
            "/p/doc.html",
            "<html><head><link rel=\"stylesheet\" href=\"https://cdn/a.css\"></head>\
             <body><style>.x{fill:url(#g)}</style></body></html>",
        );
        let project = host::project_of("/p").expect("project");
        let mut images = Images::new("/p/doc.html", &project);
        let text = project.read_file("/p/doc.html").expect("read");
        let prepared = prepare(
            &text,
            "/p/doc.html",
            &project,
            &mut images,
        )
        .expect("prepare");
        assert!(!prepared.document.contains("<link"), "样式表标签应被处理掉");
        assert!(prepared.document.contains("url(#g)"), "锚点 url 应保留");
        assert!(prepared.skipped.iter().any(|(url, _)| url.contains("cdn/a.css")));
    }
}
