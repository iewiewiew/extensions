//! 新浪财经接口：URL 拼装、GBK 解码、响应切分。
//!
//! 两个接口都要求 `Referer: https://finance.sina.com.cn/`，返回 GBK 文本；
//! 这里只做纯函数，HTTP 请求由 `lib.rs` 通过 `host::fetch` 发起。

use crate::market::{canonical, from_sina_code, Market};

pub const QUOTE_URL: &str = "https://hq.sinajs.cn/list=";
#[allow(dead_code)] // P2 搜索接入
pub const SUGGEST_URL: &str = "https://suggest3.sinajs.cn/suggest/type=11,22,25,31&key=";
pub const REFERER: &str = "https://finance.sina.com.cn/";

/// 批量报价 URL；空列表返回 `None`。
pub fn quote_url(codes: &[String]) -> Option<String> {
    if codes.is_empty() {
        return None;
    }
    Some(format!("{QUOTE_URL}{}", codes.join(",")))
}

/// 搜索 URL；关键词按 UTF-8 百分号编码。
#[allow(dead_code)] // P2 搜索接入
pub fn suggest_url(keyword: &str) -> String {
    format!("{SUGGEST_URL}{}", percent_encode(keyword.trim()))
}

#[allow(dead_code)] // P2 搜索接入
pub fn percent_encode(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// 新浪返回 GBK；名称与时间用 GBK 解，数字字段本身是 ASCII。
pub fn decode_gbk(bytes: &[u8]) -> String {
    let (text, _, _) = encoding_rs::GBK.decode(bytes);
    text.into_owned()
}

/// 把报价响应切成 `(sina 代码, 逗号分隔的 payload)`。
pub fn quote_payloads(text: &str) -> Vec<(String, String)> {
    text.lines()
        .filter_map(|line| {
            let line = line.trim();
            let rest = line.strip_prefix("var hq_str_")?;
            let (code, payload) = rest.split_once('=')?;
            if code.trim().is_empty() {
                return None;
            }
            let payload = payload
                .trim()
                .trim_start_matches('"')
                .trim_end_matches(';')
                .trim_end_matches('"');
            Some((code.to_string(), payload.to_string()))
        })
        .collect()
}

/// 一条搜索结果。
#[allow(dead_code)] // P2 搜索接入
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Suggest {
    pub market: Market,
    pub symbol: String,
    pub name: String,
}

/// 把 `suggest3` 响应解析成搜索结果；无法归类市场的条目丢弃。
#[allow(dead_code)] // P2 搜索接入
pub fn parse_suggest(text: &str) -> Vec<Suggest> {
    let mut out = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        let Some(rest) = line.strip_prefix("var suggestvalue=") else {
            continue;
        };
        let payload = rest
            .trim()
            .trim_start_matches('"')
            .trim_end_matches(';')
            .trim_end_matches('"');
        for entry in payload.split(';') {
            let fields: Vec<&str> = entry.split(',').collect();
            if fields.len() < 4 {
                continue;
            }
            let name = fields[0].trim();
            let sina = fields[3].trim();
            if name.is_empty() || sina.is_empty() {
                continue;
            }
            let Some((market, symbol)) = from_sina_code(sina) else {
                continue;
            };
            if canonical(market, &symbol).is_none() {
                continue;
            }
            let name = fields
                .get(4)
                .map(|value| value.trim())
                .filter(|value| !value.is_empty())
                .unwrap_or(name)
                .to_string();
            out.push(Suggest { market, symbol, name });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_urls() {
        assert_eq!(
            quote_url(&["sh600519".into(), "hk00700".into()]).as_deref(),
            Some("https://hq.sinajs.cn/list=sh600519,hk00700")
        );
        assert_eq!(quote_url(&[]), None);
        assert_eq!(
            suggest_url("茅台"),
            "https://suggest3.sinajs.cn/suggest/type=11,22,25,31&key=%E8%8C%85%E5%8F%B0"
        );
    }

    #[test]
    fn decodes_gbk_fixture() {
        let text = decode_gbk(include_bytes!("../tests/fixtures/quotes.gbk"));
        assert!(text.contains("贵州茅台"), "GBK 解码失败：{text}");
        assert!(text.contains("腾讯控股"));
    }

    #[test]
    fn splits_quote_lines() {
        let text = decode_gbk(include_bytes!("../tests/fixtures/quotes.gbk"));
        let payloads = quote_payloads(&text);
        assert_eq!(payloads.len(), 8);
        assert_eq!(payloads[0].0, "sh600519");
        assert!(payloads[0].1.starts_with("贵州茅台,"));
        assert!(!payloads[0].1.ends_with('"'));
        assert!(!payloads[0].1.ends_with(';'));
    }

    #[test]
    fn parses_suggest_fixture() {
        let text = decode_gbk(include_bytes!("../tests/fixtures/suggest.gbk"));
        let items = parse_suggest(&text);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].market, Market::Cn);
        assert_eq!(items[0].symbol, "600519");
        assert_eq!(items[0].name, "贵州茅台");
    }

    #[test]
    fn tolerates_garbage() {
        let text = "\nvar hq_str_ =bad;\nvar hq_str_gb_\nnot a line\n";
        assert!(quote_payloads(text).is_empty());
        assert!(parse_suggest("var suggestvalue=\"\";").is_empty());
    }
}
