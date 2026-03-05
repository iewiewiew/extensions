//! 图片内联：把 Markdown 里的本地相对路径图片读成 `data:` 地址。
//!
//! 页面（沙箱 WebView）不能联网、也不能读项目文件，所以图片必须在插件侧读出来塞进 HTML。

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use openidea_plugin::Project;

const MAX_IMAGE: usize = 8 * 1024 * 1024;
const BUDGET: usize = 16 * 1024 * 1024;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Skipped {
    pub url: String,
    pub reason: String,
}

pub struct Images<'a> {
    base: String,
    project: &'a Project,
    spent: usize,
    cache: Vec<(String, String)>,
    /// 没能内联的本地图片：面板要能说清是哪几张、为什么。
    pub skipped: Vec<Skipped>,
}

impl<'a> Images<'a> {
    // 初始化文档的图片读取器。
    pub fn new(md_path: &str, project: &'a Project) -> Self {
        let base = match md_path.rfind(|c| c == '/' || c == '\\') {
            Some(i) => md_path[..i].to_string(),
            None => String::new(),
        };
        Images { base, project, spent: 0, cache: Vec::new(), skipped: Vec::new() }
    }

    /// 返回可直接嵌进 `<img src>` 的地址；`None` 表示保持原样（远程图片、超预算）。
    pub fn resolve(&mut self, url: &str) -> Option<String> {
        let url = url.trim();
        if url.is_empty()
            || url.starts_with('#')
            || url.starts_with("data:")
            || url.starts_with("//")
            || url.contains("://")
        {
            return None;
        }
        let path = url.split(['#', '?']).next().unwrap_or(url);
        let decoded = percent_decode(path);
        let full = join(&self.base, &decoded);
        if let Some((_, hit)) = self.cache.iter().find(|(p, _)| p == &full) {
            return Some(hit.clone());
        }
        let bytes = match self.project.read_bytes(&full) {
            Ok(bytes) => bytes,
            Err(_) => {
                self.skip(url, "读取失败或不在项目里");
                return None;
            }
        };
        let mime = match mime_of(&full) {
            Some(mime) => mime,
            None => {
                self.skip(url, "不支持的图片格式");
                return None;
            }
        };
        if bytes.len() > MAX_IMAGE {
            self.skip(url, &format!("超过单张上限 8 MiB（{:.1} MiB）", megabytes(bytes.len())));
            return None;
        }
        if self.spent + bytes.len() > BUDGET {
            self.skip(url, &format!("累计超过 16 MiB 预算（这张 {:.1} MiB）", megabytes(bytes.len())));
            return None;
        }
        self.spent += bytes.len();
        let data = format!("data:{};base64,{}", mime, STANDARD.encode(&bytes));
        self.cache.push((full, data.clone()));
        Some(data)
    }

    // 记录跳过资源的原因。
    fn skip(&mut self, url: &str, reason: &str) {
        if !self.skipped.iter().any(|s| s.url == url) {
            self.skipped.push(Skipped { url: url.to_string(), reason: reason.to_string() });
        }
    }
}

// 将字节数换算为 MiB。
fn megabytes(bytes: usize) -> f64 {
    bytes as f64 / (1024.0 * 1024.0)
}

// 根据扩展名识别图片类型。
fn mime_of(path: &str) -> Option<&'static str> {
    let ext = path.rsplit('.').next()?.to_ascii_lowercase();
    Some(match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        _ => return None,
    })
}

// 路径可能含百分号编码，例如文件名中的空格。
fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = |b: u8| -> Option<u8> {
                match b {
                    b'0'..=b'9' => Some(b - b'0'),
                    b'a'..=b'f' => Some(b - b'a' + 10),
                    b'A'..=b'F' => Some(b - b'A' + 10),
                    _ => None,
                }
            };
            if let (Some(hi), Some(lo)) = (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                out.push(hi * 16 + lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// 取文档所在目录。
pub fn parent_dir(path: &str) -> String {
    match path.rfind(|c| c == '/' || c == '\\') {
        Some(i) => path[..i].to_string(),
        None => String::new(),
    }
}

/// 把文档里的相对地址解析成项目内的绝对路径；远程、`data:`、纯 `#` 片段都不算本地。
pub fn local_path(base: &str, url: &str) -> Option<String> {
    let url = url.trim();
    if url.is_empty() || url.starts_with('#') || url.starts_with("data:") || url.starts_with("//") || url.contains("://") {
        return None;
    }
    let path = url.split(['#', '?']).next().unwrap_or(url);
    Some(join(base, &percent_decode(path)))
}

// 合并目录和相对路径，并消除 . 和 ..。
pub fn join(base: &str, rel: &str) -> String {
    let mut parts: Vec<&str> = Vec::new();
    let absolute = rel.starts_with('/');
    if !absolute && !base.is_empty() {
        for part in base.split('/') {
            parts.push(part);
        }
    }
    for part in rel.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    let joined = parts.join("/");
    if absolute {
        format!("/{joined}")
    } else {
        joined
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // 验证相对路径归一化。
    #[test]
    fn join_normalizes_relative_paths() {
        assert_eq!(join("/p/docs", "img/a.png"), "/p/docs/img/a.png");
        assert_eq!(join("/p/docs", "../assets/a.png"), "/p/assets/a.png");
        assert_eq!(join("/p/docs", "./a.png"), "/p/docs/a.png");
        assert_eq!(join("", "a.png"), "a.png");
    }

    // 验证百分号路径解码。
    #[test]
    fn percent_decoding() {
        assert_eq!(percent_decode("a%20b.png"), "a b.png");
        assert_eq!(percent_decode("100%25.png"), "100%.png");
        assert_eq!(percent_decode("%zz"), "%zz");
    }

    // 验证图片大小的显示精度。
    #[test]
    fn megabytes_rounds_for_display() {
        assert!((megabytes(4 * 1024 * 1024) - 4.0).abs() < 0.001);
        assert!((megabytes(5 * 1024 * 1024 + 100) - 5.0).abs() < 0.01);
    }

    // 验证扩展名与图片类型的映射。
    #[test]
    fn mime_by_extension() {
        assert_eq!(mime_of("a.PNG"), Some("image/png"));
        assert_eq!(mime_of("a.txt"), None);
    }
}
