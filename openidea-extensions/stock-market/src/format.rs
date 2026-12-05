//! 展示格式化：价格、涨跌、涨跌幅、行情时间。
//!
//! 涨跌方向用 `▲▼` 文本表达，颜色由界面负责，避免只靠颜色可读性差。

use crate::market::Market;

pub fn decimals(market: Market) -> usize {
    match market {
        Market::Cn | Market::Hk => 2,
        Market::Us => 2,
        Market::Pm => 2,
    }
}

/// 价格；缺失（0 或非有限值）显示破折号，停牌行仍可见。
pub fn price(market: Market, value: f64) -> String {
    if !value.is_finite() || value <= 0.0 {
        return "—".to_string();
    }
    format!("{value:.prec$}", prec = decimals(market))
}

/// 涨跌额，带正负号。
#[allow(dead_code)] // P2 行情窗列使用
pub fn change(market: Market, value: f64) -> String {
    if !value.is_finite() || value == 0.0 {
        return "0.00".to_string();
    }
    format!("{value:+.prec$}", prec = decimals(market))
}

/// 涨跌幅，带正负号与百分号。
pub fn pct(value: f64) -> String {
    if !value.is_finite() {
        return "—".to_string();
    }
    format!("{value:+.2}%")
}

/// 涨跌方向符号。
pub fn arrow(value: f64) -> &'static str {
    if !value.is_finite() || value == 0.0 {
        "—"
    } else if value > 0.0 {
        "▲"
    } else {
        "▼"
    }
}

/// 「价格 ▲0.19%」组合，供状态栏与通知用。
pub fn compact(market: Market, price_value: f64, change_pct: f64) -> String {
    format!(
        "{} {}{}",
        price(market, price_value),
        arrow(change_pct),
        pct(change_pct)
    )
}

/// 从「2026-12-04 11:30:00」「2026/12/04 11:58」里取时间部分。
pub fn quote_time(raw: &str) -> String {
    raw.split_whitespace()
        .next_back()
        .filter(|value| value.contains(':'))
        .unwrap_or(raw)
        .to_string()
}

/// 状态栏用短名：自定义简称优先，否则取名称前两个字。
pub fn short_label(name: &str, label: Option<&str>) -> String {
    let custom = label.unwrap_or("").trim();
    if !custom.is_empty() {
        return custom.to_string();
    }
    name.chars().take(2).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prices_follow_market() {
        assert_eq!(price(Market::Cn, 1506.4), "1506.40");
        assert_eq!(price(Market::Hk, 339.2), "339.20");
        assert_eq!(price(Market::Us, 346.85), "346.85");
        assert_eq!(price(Market::Pm, 3687.17), "3687.17");
        assert_eq!(price(Market::Cn, 0.0), "—");
    }

    #[test]
    fn signed_change_and_pct() {
        assert_eq!(change(Market::Cn, 21.4), "+21.40");
        assert_eq!(change(Market::Cn, -4.1), "-4.10");
        assert_eq!(pct(1.54), "+1.54%");
        assert_eq!(pct(-0.761), "-0.76%");
        assert_eq!(pct(0.0), "+0.00%");
    }

    #[test]
    fn arrows() {
        assert_eq!(arrow(1.0), "▲");
        assert_eq!(arrow(-1.0), "▼");
        assert_eq!(arrow(0.0), "—");
    }

    #[test]
    fn times() {
        assert_eq!(quote_time("2026-12-04 11:30:00"), "11:30:00");
        assert_eq!(quote_time("2026-12-04 09:19:59"), "09:19:59");
        assert_eq!(quote_time("2026/12/04 11:58"), "11:58");
        assert_eq!(quote_time("11:58"), "11:58");
    }

    #[test]
    fn short_labels() {
        assert_eq!(short_label("贵州茅台", Some("茅台")), "茅台");
        assert_eq!(short_label("贵州茅台", None), "贵州");
        assert_eq!(short_label("A", None), "A");
    }

    #[test]
    fn compact_line() {
        assert_eq!(compact(Market::Cn, 1506.4, 1.44), "1506.40 ▲+1.44%");
    }
}
