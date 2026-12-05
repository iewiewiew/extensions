//! 市场类型、代码规范化，以及自选股代码到新浪接口代码的映射。
//!
//! 规则与仓库内 Chrome / VSCode / IDEA 三端保持一致：
//! - A 股：`600519`、`sh600519` 都规范成 `600519`；`000001` 视为上证指数（`sh000001`），
//!   个股平安银行需要显式写 `sz000001`。
//! - 港股：`700`、`hk00700` → `00700`；美股：`aapl`、`gb_aapl` → `AAPL`；
//! - 贵金属：`xau`、`hf_xau`、`黄金` → `XAU`，`au9999` → `AU9999`（走 `gds_`）。

/// 市场类型，与三端 `MarketType` 的取值一一对应。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Market {
    Cn,
    Hk,
    Us,
    Pm,
}

impl Market {
    /// 存储与导出使用的市场标识（`CN` / `HK` / `US` / `PM`）。
    pub fn as_str(self) -> &'static str {
        match self {
            Market::Cn => "CN",
            Market::Hk => "HK",
            Market::Us => "US",
            Market::Pm => "PM",
        }
    }

    /// 界面显示用的中文名。
    pub fn label(self) -> &'static str {
        match self {
            Market::Cn => "沪深",
            Market::Hk => "港股",
            Market::Us => "美股",
            Market::Pm => "贵金属",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_uppercase().as_str() {
            "CN" | "SH" | "SZ" | "A" => Some(Market::Cn),
            "HK" => Some(Market::Hk),
            "US" => Some(Market::Us),
            "PM" | "GOLD" => Some(Market::Pm),
            _ => None,
        }
    }
}

/// 贵金属常见别名，与 IDEA 端 `SinaCodeMapper` 一致。
const PM_ALIASES: &[(&str, &str)] = &[
    ("黄金", "XAU"),
    ("国际金价", "XAU"),
    ("伦敦金", "XAU"),
    ("GOLD", "XAU"),
    ("白银", "XAG"),
    ("国际银价", "XAG"),
    ("伦敦银", "XAG"),
    ("SILVER", "XAG"),
    ("纽约黄金", "GC"),
    ("纽约白银", "SI"),
    ("沪金99", "AU9999"),
    ("上海金", "AU9999"),
];

fn normalize_pm(raw: &str) -> String {
    let upper = raw.trim().to_ascii_uppercase();
    for (alias, code) in PM_ALIASES {
        if upper == *alias {
            return code.to_string();
        }
    }
    upper
}

fn is_digits(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|b| b.is_ascii_digit())
}

/// 把用户输入规范化成该市场下的标准代码；非法输入返回 `None`。
pub fn canonical(market: Market, raw: &str) -> Option<String> {
    let raw = raw.trim();
    if raw.is_empty() {
        return None;
    }
    let upper = raw.to_ascii_uppercase();
    match market {
        Market::Cn => {
            let body = upper
                .strip_prefix("SH")
                .or_else(|| upper.strip_prefix("SZ"))
                .or_else(|| upper.strip_prefix("BJ"))
                .unwrap_or(&upper);
            (body.len() == 6 && is_digits(body)).then(|| body.to_string())
        }
        Market::Hk => {
            let body = upper.strip_prefix("HK").unwrap_or(&upper);
            let digits: String = body.chars().filter(|c| c.is_ascii_digit()).collect();
            (!digits.is_empty() && digits.len() <= 5).then(|| format!("{digits:0>5}"))
        }
        Market::Us => {
            let body = upper
                .strip_prefix("GB_")
                .or_else(|| upper.strip_prefix("US_"))
                .unwrap_or(&upper);
            let valid = (1..=20).contains(&body.len())
                && body
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-');
            valid.then(|| body.to_string())
        }
        Market::Pm => {
            let body = normalize_pm(upper.strip_prefix("HF_").or_else(|| upper.strip_prefix("GDS_")).unwrap_or(&upper));
            let valid = (1..=12).contains(&body.len())
                && body
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
            valid.then_some(body)
        }
    }
}

/// 从任意写法推断市场与标准代码。识别不了的返回 `None`。
#[allow(dead_code)] // P2 添加自选时使用
pub fn infer(raw: &str) -> Option<(Market, String)> {
    let upper = raw.trim().to_ascii_uppercase();
    if upper.is_empty() {
        return None;
    }

    const PREFIXES: &[(&str, Market)] = &[
        ("SH", Market::Cn),
        ("SZ", Market::Cn),
        ("BJ", Market::Cn),
        ("HK", Market::Hk),
        ("GB_", Market::Us),
        ("US_", Market::Us),
        ("HF_", Market::Pm),
        ("GDS_", Market::Pm),
    ];
    for (prefix, market) in PREFIXES {
        if upper.starts_with(prefix) {
            return canonical(*market, &upper).map(|symbol| (*market, symbol));
        }
    }

    if is_digits(&upper) {
        return match upper.len() {
            6 => canonical(Market::Cn, &upper).map(|s| (Market::Cn, s)),
            1..=5 => canonical(Market::Hk, &upper).map(|s| (Market::Hk, s)),
            _ => None,
        };
    }

    if PM_ALIASES.iter().any(|(alias, _)| upper == *alias || upper == alias.to_ascii_uppercase()) {
        return canonical(Market::Pm, &upper).map(|s| (Market::Pm, s));
    }

    None
}

/// 自选代码 → 新浪接口代码（`sh600519` / `hk00700` / `gb_AAPL` / `hf_XAU`）。
pub fn sina_code(market: Market, symbol: &str) -> Option<String> {
    let symbol = canonical(market, symbol)?;
    Some(match market {
        Market::Cn => {
            // 与三端一致：000001 当作上证指数；5 开头（ETF/基金）在上交所。
            let sh = symbol == "000001" || symbol.starts_with('6') || symbol.starts_with('5');
            format!("{}{}", if sh { "sh" } else { "sz" }, symbol)
        }
        Market::Hk => format!("hk{symbol}"),
        Market::Us => format!("gb_{symbol}"),
        Market::Pm => {
            if symbol == "AU9999" {
                "gds_AU9999".to_string()
            } else {
                format!("hf_{symbol}")
            }
        }
    })
}

/// 新浪代码 → (市场, 标准代码)，用于搜索结果的归类。
pub fn from_sina_code(code: &str) -> Option<(Market, String)> {
    let lower = code.trim().to_ascii_lowercase();
    let (market, rest) = if let Some(rest) = lower.strip_prefix("sh") {
        (Market::Cn, rest)
    } else if let Some(rest) = lower.strip_prefix("sz") {
        (Market::Cn, rest)
    } else if let Some(rest) = lower.strip_prefix("bj") {
        (Market::Cn, rest)
    } else if let Some(rest) = lower.strip_prefix("hk") {
        (Market::Hk, rest)
    } else if let Some(rest) = lower.strip_prefix("gb_") {
        (Market::Us, rest)
    } else if let Some(rest) = lower.strip_prefix("us_") {
        (Market::Us, rest)
    } else if let Some(rest) = lower.strip_prefix("hf_") {
        (Market::Pm, rest)
    } else if let Some(rest) = lower.strip_prefix("gds_") {
        (Market::Pm, rest)
    } else {
        return None;
    };
    canonical(market, rest).map(|symbol| (market, symbol))
}

/// 东方财富图表接口的市场编号（`secid` 形如 `1.600519`）。
/// 美股交易所未知，按 NASDAQ / NYSE / AMEX 依次尝试。
pub fn em_secids(market: Market, symbol: &str) -> Vec<String> {
    let Some(symbol) = canonical(market, symbol) else {
        return Vec::new();
    };
    match market {
        Market::Cn => {
            let sh = symbol == "000001" || symbol.starts_with('6') || symbol.starts_with('5');
            vec![format!("{}.{}", if sh { 1 } else { 0 }, symbol)]
        }
        Market::Hk => vec![format!("116.{symbol}")],
        Market::Us => vec![
            format!("105.{symbol}"),
            format!("106.{symbol}"),
            format!("107.{symbol}"),
        ],
        Market::Pm => Vec::new(),
    }
}

/// A 股指数代码（`sh000xxx` / `sz399xxx`），解析字段与个股不同。
pub fn is_cn_index(sina_code: &str) -> bool {
    let lower = sina_code.to_ascii_lowercase();
    lower.starts_with("sh000") || lower.starts_with("sz399")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_cn() {
        assert_eq!(canonical(Market::Cn, "sh600519").as_deref(), Some("600519"));
        assert_eq!(canonical(Market::Cn, " 600519 ").as_deref(), Some("600519"));
        assert_eq!(canonical(Market::Cn, "60051"), None);
        assert_eq!(canonical(Market::Cn, "6005199"), None);
        assert_eq!(canonical(Market::Cn, "abcxyz"), None);
    }

    #[test]
    fn canonical_hk_pads_and_strips() {
        assert_eq!(canonical(Market::Hk, "700").as_deref(), Some("00700"));
        assert_eq!(canonical(Market::Hk, "hk00700").as_deref(), Some("00700"));
        assert_eq!(canonical(Market::Hk, "hk700").as_deref(), Some("00700"));
        assert_eq!(canonical(Market::Hk, "007001"), None);
    }

    #[test]
    fn canonical_us_and_pm() {
        assert_eq!(canonical(Market::Us, "gb_aapl").as_deref(), Some("AAPL"));
        assert_eq!(canonical(Market::Us, "brk.b").as_deref(), Some("BRK.B"));
        assert_eq!(canonical(Market::Pm, "hf_xau").as_deref(), Some("XAU"));
        assert_eq!(canonical(Market::Pm, "黄金").as_deref(), Some("XAU"));
        assert_eq!(canonical(Market::Pm, "沪金99").as_deref(), Some("AU9999"));
        assert_eq!(canonical(Market::Pm, ""), None);
    }

    #[test]
    fn infer_markets() {
        assert_eq!(infer("600519"), Some((Market::Cn, "600519".into())));
        assert_eq!(infer("sh600519"), Some((Market::Cn, "600519".into())));
        assert_eq!(infer("00700"), Some((Market::Hk, "00700".into())));
        assert_eq!(infer("hk700"), Some((Market::Hk, "00700".into())));
        assert_eq!(infer("gb_aapl"), Some((Market::Us, "AAPL".into())));
        assert_eq!(infer("hf_xau"), Some((Market::Pm, "XAU".into())));
        assert_eq!(infer("茅台"), None);
    }

    #[test]
    fn sina_codes() {
        assert_eq!(sina_code(Market::Cn, "600519").as_deref(), Some("sh600519"));
        assert_eq!(sina_code(Market::Cn, "000001").as_deref(), Some("sh000001"));
        assert_eq!(sina_code(Market::Cn, "000002").as_deref(), Some("sz000002"));
        assert_eq!(sina_code(Market::Cn, "300750").as_deref(), Some("sz300750"));
        assert_eq!(sina_code(Market::Cn, "510300").as_deref(), Some("sh510300"));
        assert_eq!(sina_code(Market::Hk, "700").as_deref(), Some("hk00700"));
        assert_eq!(sina_code(Market::Us, "aapl").as_deref(), Some("gb_AAPL"));
        assert_eq!(sina_code(Market::Pm, "xau").as_deref(), Some("hf_XAU"));
        assert_eq!(sina_code(Market::Pm, "AU9999").as_deref(), Some("gds_AU9999"));
    }

    #[test]
    fn from_codes_and_index() {
        assert_eq!(from_sina_code("sh600519"), Some((Market::Cn, "600519".into())));
        assert_eq!(from_sina_code("hk00700"), Some((Market::Hk, "00700".into())));
        assert_eq!(from_sina_code("gb_AAPL"), Some((Market::Us, "AAPL".into())));
        assert_eq!(from_sina_code("hf_XAU"), Some((Market::Pm, "XAU".into())));
        assert!(is_cn_index("sh000001"));
        assert!(is_cn_index("sz399001"));
        assert!(!is_cn_index("sh600519"));
    }

    #[test]
    fn em_secid_candidates() {
        assert_eq!(em_secids(Market::Cn, "600519"), vec!["1.600519"]);
        assert_eq!(em_secids(Market::Cn, "000002"), vec!["0.000002"]);
        assert_eq!(em_secids(Market::Hk, "700"), vec!["116.00700"]);
        assert_eq!(
            em_secids(Market::Us, "aapl"),
            vec!["105.AAPL", "106.AAPL", "107.AAPL"]
        );
        assert!(em_secids(Market::Pm, "XAU").is_empty());
    }
}
