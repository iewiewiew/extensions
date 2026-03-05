//! 新浪报价解析：按市场分别取字段。
//!
//! 字段位置来自真实样本（`tests/fixtures/quotes.gbk`），与 IDEA 端
//! `SinaQuoteParser` 的分支一致，个别位置按样本修正（美股昨收、贵金属昨收）。

use crate::market::{is_cn_index, Market};

/// 一条实时报价。
#[derive(Clone, Debug, PartialEq)]
pub struct Quote {
    pub market: Market,
    pub symbol: String,
    pub sina_code: String,
    pub name: String,
    pub price: f64,
    pub prev_close: f64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub volume: f64,
    pub amount: f64,
    pub change: f64,
    pub change_pct: f64,
    /// 行情时间（原文），展示时再裁剪。
    pub time: String,
    /// 价格缺失（停牌或接口只回了空壳）时为 true，列表仍保留该行。
    pub stale: bool,
    /// 贵金属单位：`美元/盎司` 或 `元/克`。
    pub unit: Option<&'static str>,
}

fn num(fields: &[&str], index: usize, fallback: f64) -> f64 {
    fields
        .get(index)
        .map(|value| value.trim())
        .and_then(|v| v.parse::<f64>().ok())
        .filter(|v| v.is_finite())
        .unwrap_or(fallback)
}

fn text(fields: &[&str], index: usize) -> String {
    fields.get(index).map(|value| value.trim()).unwrap_or_default().to_string()
}

/// 解析单只标的；payload 为空（接口没有该代码）时返回 `None`。
pub fn parse(market: Market, symbol: &str, sina_code: &str, payload: &str) -> Option<Quote> {
    if payload.trim().is_empty() {
        return None;
    }
    let fields: Vec<&str> = payload.split(',').collect();
    let build = |name: String,
                 price: f64,
                 prev_close: f64,
                 open: f64,
                 high: f64,
                 low: f64,
                 volume: f64,
                 amount: f64,
                 pct_field: Option<f64>,
                 time: String,
                 unit: Option<&'static str>| {
        let stale = !(price > 0.0);
        let prev = if prev_close > 0.0 { prev_close } else { price };
        let change = if prev > 0.0 { price - prev } else { 0.0 };
        let change_pct = pct_field
            .filter(|value| value.is_finite())
            .unwrap_or_else(|| if prev > 0.0 { change / prev * 100.0 } else { 0.0 });
        Some(Quote {
            market,
            symbol: symbol.to_string(),
            sina_code: sina_code.to_string(),
            name: if name.is_empty() { symbol.to_string() } else { name },
            price,
            prev_close: prev,
            open,
            high,
            low,
            volume,
            amount,
            change,
            change_pct,
            time,
            stale,
            unit,
        })
    };

    match market {
        Market::Cn => {
            if fields.len() < 6 {
                return None;
            }
            let date = text(&fields, 30);
            let clock = text(&fields, 31);
            let time = format!("{date} {clock}").trim().to_string();
            if is_cn_index(sina_code) {
                // 指数与 A 股相同：今开、昨收、现价、最高、最低。
                build(
                    text(&fields, 0),
                    num(&fields, 3, 0.0),
                    num(&fields, 2, 0.0),
                    num(&fields, 1, 0.0),
                    num(&fields, 4, 0.0),
                    num(&fields, 5, 0.0),
                    num(&fields, 8, 0.0),
                    num(&fields, 9, 0.0),
                    None,
                    time,
                    None,
                )
            } else {
                build(
                    text(&fields, 0),
                    num(&fields, 3, 0.0),
                    num(&fields, 2, 0.0),
                    num(&fields, 1, 0.0),
                    num(&fields, 4, 0.0),
                    num(&fields, 5, 0.0),
                    num(&fields, 8, 0.0),
                    num(&fields, 9, 0.0),
                    None,
                    time,
                    None,
                )
            }
        }
        Market::Hk => {
            if fields.len() < 9 {
                return None;
            }
            let name = text(&fields, 1);
            let time = format!("{} {}", text(&fields, 17), text(&fields, 18));
            build(
                name,
                num(&fields, 6, 0.0),
                num(&fields, 3, 0.0),
                num(&fields, 2, 0.0),
                num(&fields, 4, 0.0),
                num(&fields, 5, 0.0),
                num(&fields, 12, 0.0),
                num(&fields, 11, 0.0),
                Some(num(&fields, 8, f64::NAN)),
                time.trim().to_string(),
                None,
            )
        }
        Market::Us => {
            if fields.len() < 7 {
                return None;
            }
            let price = num(&fields, 1, 0.0);
            let prev = num(&fields, 26, price - num(&fields, 4, 0.0));
            build(
                text(&fields, 0),
                price,
                prev,
                num(&fields, 5, 0.0),
                num(&fields, 6, 0.0),
                num(&fields, 7, 0.0),
                num(&fields, 10, 0.0),
                num(&fields, 12, 0.0),
                Some(num(&fields, 2, f64::NAN)),
                text(&fields, 3),
                None,
            )
        }
        Market::Pm => {
            if fields.len() < 6 {
                return None;
            }
            let name = text(&fields, 13);
            let time = format!("{} {}", text(&fields, 12), text(&fields, 6));
            if sina_code.to_ascii_lowercase().starts_with("gds_") {
                build(
                    name,
                    num(&fields, 0, 0.0),
                    num(&fields, 7, 0.0),
                    num(&fields, 2, 0.0),
                    num(&fields, 4, 0.0),
                    num(&fields, 5, 0.0),
                    num(&fields, 9, 0.0),
                    0.0,
                    None,
                    time.trim().to_string(),
                    Some("元/克"),
                )
            } else {
                build(
                    name,
                    num(&fields, 0, 0.0),
                    num(&fields, 7, num(&fields, 1, 0.0)),
                    num(&fields, 2, 0.0),
                    num(&fields, 4, 0.0),
                    num(&fields, 5, 0.0),
                    0.0,
                    0.0,
                    None,
                    time.trim().to_string(),
                    Some("美元/盎司"),
                )
            }
        }
    }
}

/// 解析新浪 `USDCNY` 报价，用于贵金属换算（取买卖价均值，退化用第 4 位）。
pub fn parse_usdcny(payload: &str) -> Option<f64> {
    let fields: Vec<&str> = payload.split(',').collect();
    let number = |index: usize| {
        fields
            .get(index)
            .map(|value| value.trim())
            .and_then(|value| value.parse::<f64>().ok())
            .filter(|value| value.is_finite() && *value > 0.0)
    };
    let bid = number(1);
    let ask = number(2);
    match (bid, ask) {
        (Some(bid), Some(ask)) => Some((bid + ask) / 2.0),
        _ => number(3),
    }
}

/// 把报价转成页面快照用的 JSON 数组。
pub fn values(quotes: &[Quote]) -> Vec<serde_json::Value> {
    quotes
        .iter()
        .map(|q| {
            serde_json::json!({
                "market": q.market.as_str(),
                "symbol": q.symbol,
                "code": q.sina_code,
                "name": q.name,
                "price": q.price,
                "prevClose": q.prev_close,
                "open": q.open,
                "high": q.high,
                "low": q.low,
                "volume": q.volume,
                "amount": q.amount,
                "change": q.change,
                "changePct": q.change_pct,
                "time": q.time,
                "stale": q.stale,
                "unit": q.unit,
            })
        })
        .collect()
}

/// 缓存与页面快照统一用这个 JSON 形状；`usd_cny` 只在自选含贵金属时有值。
pub fn to_json(quotes: &[Quote], fetched_at: &str, usd_cny: Option<f64>) -> String {
    serde_json::json!({
        "fetchedAt": fetched_at,
        "usdCny": usd_cny,
        "quotes": values(quotes),
    })
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sina::{decode_gbk, quote_payloads};

    fn fixture() -> Vec<(String, String)> {
        let text = decode_gbk(include_bytes!("../tests/fixtures/quotes.gbk"));
        quote_payloads(&text)
    }

    fn quote_for(code: &str) -> Quote {
        let (market, symbol) = crate::market::from_sina_code(code).expect("code");
        let payload = fixture()
            .into_iter()
            .find(|(sina, _)| sina == code)
            .map(|(_, payload)| payload)
            .expect("fixture line");
        parse(market, &symbol, code, &payload).expect("parsed")
    }

    #[test]
    fn parses_cn_stock() {
        let q = quote_for("sh600519");
        assert_eq!(q.name, "贵州茅台");
        assert_eq!(q.market, Market::Cn);
        assert!((q.price - 1506.40).abs() < 0.001);
        assert!((q.prev_close - 1485.00).abs() < 0.001);
        assert!((q.high - 1514.27).abs() < 0.001);
        assert!((q.low - 1472.80).abs() < 0.001);
        assert!((q.open - 1489.88).abs() < 0.001);
        assert!(q.volume > 2_000_000.0);
        assert!(q.time.starts_with("2026-12-04"));
        assert!(!q.stale);
    }

    #[test]
    fn parses_cn_index_layout() {
        let q = quote_for("sh000001");
        assert_eq!(q.name, "上证指数");
        assert!((q.price - 3641.1724).abs() < 0.001);
        assert!((q.prev_close - 3664.0214).abs() < 0.001);
        assert!((q.open - 3685.622).abs() < 0.001);
    }

    #[test]
    fn sse_index_uses_current_price_not_open() {
        let q = parse(
            Market::Cn, "000001", "sh000001",
            "上证指数,3600.0986,3600.6209,3639.5948,3640.0,3599.0",
        ).unwrap();
        assert_eq!(format!("{:.2}", q.price), "3639.59");
        assert_eq!(format!("{:+.2}%", q.change_pct), "+1.08%");
    }

    #[test]
    fn parses_hk() {
        let q = quote_for("hk00700");
        assert_eq!(q.name, "腾讯控股");
        assert!((q.price - 339.2).abs() < 0.001);
        assert!((q.prev_close - 341.8).abs() < 0.001);
        assert!(q.change < 0.0);
        assert!((q.change_pct - (-0.761)).abs() < 0.01);
    }

    #[test]
    fn parses_us_with_previous_close() {
        let q = quote_for("gb_aapl");
        assert_eq!(q.name, "苹果");
        assert!((q.price - 346.85).abs() < 0.001);
        assert!((q.prev_close - 350.95).abs() < 0.001);
        assert!((q.change - (-4.10)).abs() < 0.001);
        assert!(q.time.starts_with("2026-12-04"));
    }

    #[test]
    fn parses_pm_gold_and_shanghai() {
        let xau = quote_for("hf_XAU");
        assert_eq!(xau.name, "伦敦金（现货黄金）");
        assert_eq!(xau.unit, Some("美元/盎司"));
        assert!((xau.price - 3687.17).abs() < 0.001);
        assert!((xau.prev_close - 3733.27).abs() < 0.001);

        let gc = quote_for("hf_GC");
        assert!((gc.prev_close - 3770.90).abs() < 0.001, "空昨收要用样本里的 3770.9");

        let autd = quote_for("gds_AUTD");
        assert_eq!(autd.unit, Some("元/克"));
        assert!((autd.price - 790.01).abs() < 0.001);
        assert!((autd.prev_close - 785.20).abs() < 0.001);
    }

    #[test]
    fn empty_payload_is_none() {
        assert!(parse(Market::Pm, "XAU", "hf_XAU", "").is_none());
        assert!(parse(Market::Cn, "600519", "sh600519", "").is_none());
    }

    #[test]
    fn stale_row_keeps_name() {
        let payload = "停牌股,0.000,10.000,0.000,0.000,0.000,0.000,0.000,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-04,10:00:00,00";
        let q = parse(Market::Cn, "600001", "sh600001", payload).unwrap();
        assert!(q.stale);
        assert_eq!(q.name, "停牌股");
    }

    #[test]
    fn parses_shanghai_gold_au9999() {
        let payload = "806.32,0,796.11,809.98,809.00,779.00,02:30:00,782.49,786.50,13654,10.00,1.00,2026-12-05,沪金99";
        let quote = parse(Market::Pm, "AU9999", "gds_AU9999", payload).expect("au9999");
        assert_eq!(quote.name, "沪金99");
        assert!((quote.price - 806.32).abs() < 0.001);
        assert!((quote.prev_close - 782.49).abs() < 0.001);
        assert!((quote.high - 809.00).abs() < 0.001);
        assert!((quote.low - 779.00).abs() < 0.001);
        assert_eq!(quote.unit, Some("元/克"));
    }

    #[test]
    fn parses_usdcny() {
        let payload = "13:55:01,6.6686,6.6690,6.6596,101,6.6628,6.6701,6.6600,6.6690,美元人民币,2026-12-04";
        let rate = parse_usdcny(payload).unwrap();
        assert!((rate - 6.6688).abs() < 0.0001);
        assert!(parse_usdcny("").is_none());
    }

    #[test]
    fn json_shape() {
        let json = to_json(&[quote_for("sh600519")], "11:30:00", Some(6.6688));
        let value: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(value["quotes"][0]["symbol"], "600519");
        assert_eq!(value["quotes"][0]["market"], "CN");
        assert_eq!(value["fetchedAt"], "11:30:00");
        assert!((value["usdCny"].as_f64().unwrap() - 6.6688).abs() < 0.0001);
    }
}
