//! 自选股、设置与行情快照的持久化。
//!
//! 自选股格式与三端导出的 `stock-market-watchlist` v1 保持字段一致：
//! `market`（CN/HK/US/PM）、`symbol`、`name`，可选 `label`。

use crate::market::Market;
use openidea_plugin::{host, Error};

pub const WATCH_KEY: &str = "watch.v1";
pub const CACHE_KEY: &str = "cache.v1";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct WatchItem {
    /// `CN` / `HK` / `US` / `PM`
    pub market: String,
    pub symbol: String,
    pub name: String,
    pub label: Option<String>,
}

impl WatchItem {
    pub fn new(market: Market, symbol: &str, name: &str) -> Self {
        Self {
            market: market.as_str().to_string(),
            symbol: symbol.to_string(),
            name: name.to_string(),
            label: None,
        }
    }

    pub fn with_label(mut self, label: &str) -> Self {
        self.label = Some(label.to_string());
        self
    }

    pub fn market_type(&self) -> Option<Market> {
        Market::parse(&self.market)
    }
}

/// 首次使用时给出四只常用标的：上证指数、大盘金价（沪金99）、招商银行、国际金价（伦敦金）。
pub fn seed() -> Vec<WatchItem> {
    vec![
        WatchItem::new(Market::Cn, "000001", "上证指数").with_label("上证"),
        WatchItem::new(Market::Pm, "AU9999", "大盘金价").with_label("金价"),
        WatchItem::new(Market::Cn, "600036", "招商银行").with_label("招行"),
        WatchItem::new(Market::Pm, "XAU", "国际金价").with_label("国际"),
    ]
}

/// 更早版本写入的示例组合；升级时整体替换成新示例。
fn legacy_seeds() -> [Vec<WatchItem>; 2] {
    [
        // 0.1.2 及更早：四市场各一只。
        vec![
            WatchItem::new(Market::Cn, "600519", "贵州茅台"),
            WatchItem::new(Market::Hk, "00700", "腾讯控股"),
            WatchItem::new(Market::Us, "AAPL", "苹果"),
            WatchItem::new(Market::Pm, "XAU", "伦敦金"),
        ],
        // 0.0.1 早期：三只，大盘金价曾是伦敦金。
        vec![
            WatchItem::new(Market::Cn, "000001", "上证指数").with_label("上证"),
            WatchItem::new(Market::Pm, "XAU", "大盘金价").with_label("金价"),
            WatchItem::new(Market::Cn, "600036", "招商银行").with_label("招行"),
        ],
    ]
}

fn is_legacy_seed(items: &[WatchItem]) -> bool {
    legacy_seeds().iter().any(|seed| items == seed.as_slice())
}

pub fn to_json(items: &[WatchItem]) -> String {
    let rows: Vec<serde_json::Value> = items
        .iter()
        .map(|item| {
            let mut row = serde_json::json!({
                "market": item.market,
                "symbol": item.symbol,
                "name": item.name,
            });
            if let Some(label) = item.label.as_deref() {
                row["label"] = serde_json::Value::String(label.to_string());
            }
            row
        })
        .collect();
    serde_json::json!({ "version": 1, "items": rows }).to_string()
}

/// 解析自选股 JSON；也接受三端导出的 `watchlist` 字段名（导入功能在 P2 接入）。
pub fn parse(raw: &str) -> Option<Vec<WatchItem>> {
    let value: serde_json::Value = serde_json::from_str(raw).ok()?;
    let array = value
        .get("items")
        .or_else(|| value.get("watchlist"))
        .and_then(|value| value.as_array())?;
    let mut items = Vec::new();
    for entry in array {
        let Some(market) = entry
            .get("market")
            .or_else(|| entry.get("marketType"))
            .and_then(|value| value.as_str())
            .and_then(Market::parse)
        else {
            continue;
        };
        let Some(raw_symbol) = entry.get("symbol").and_then(|value| value.as_str()) else {
            continue;
        };
        let Some(symbol) = crate::market::canonical(market, raw_symbol) else {
            continue;
        };
        let name = entry
            .get("name")
            .and_then(|value| value.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let label = entry
            .get("label")
            .and_then(|value| value.as_str())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);
        let display = if name.is_empty() { symbol.clone() } else { name };
        items.push(WatchItem {
            market: market.as_str().to_string(),
            symbol,
            name: display,
            label,
        });
    }
    Some(items)
}

/// 只读已有自选，不存在时返回 `None`（不写初始数据，导入用）。
pub fn load_stored() -> Result<Option<Vec<WatchItem>>, Error> {
    Ok(host::storage::get(WATCH_KEY)?.and_then(|raw| parse(&raw)))
}

/// 读取自选；没有存储时写入并返回四只初始自选。
pub fn load() -> Result<Vec<WatchItem>, Error> {
    match host::storage::get(WATCH_KEY)? {
        Some(raw) => {
            let items = parse(&raw).unwrap_or_else(seed);
            if is_legacy_seed(&items) {
                let fresh = seed();
                save(&fresh)?;
                return Ok(fresh);
            }
            Ok(items)
        }
        None => {
            let items = seed();
            save(&items)?;
            Ok(items)
        }
    }
}

pub fn save(items: &[WatchItem]) -> Result<(), Error> {
    host::storage::set(WATCH_KEY, &to_json(items))
}

pub fn save_cache(snapshot: &str) -> Result<(), Error> {
    host::storage::set(CACHE_KEY, snapshot)
}

#[allow(dead_code)] // P2 行情窗首屏快照
pub fn load_cache() -> Option<String> {
    host::storage::get(CACHE_KEY).ok().flatten()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_seed_is_replaced() {
        let raw = r#"{"version":1,"items":[
            {"market":"CN","symbol":"600519","name":"贵州茅台"},
            {"market":"HK","symbol":"00700","name":"腾讯控股"},
            {"market":"US","symbol":"AAPL","name":"苹果"},
            {"market":"PM","symbol":"XAU","name":"伦敦金"}
        ]}"#;
        let items = parse(raw).expect("legacy seed");
        assert!(is_legacy_seed(&items), "旧示例应被识别");
        let fresh = seed();
        assert_eq!(fresh.len(), 4);
        assert_eq!(fresh[0].symbol, "000001");
        assert_eq!(fresh[1].symbol, "AU9999");
        assert_eq!(fresh[2].symbol, "600036");
        assert_eq!(fresh[3].symbol, "XAU");
    }

    #[test]
    fn roundtrip() {
        let items = seed();
        let json = to_json(&items);
        let back = parse(&json).expect("parse");
        assert_eq!(items, back);
    }

    #[test]
    fn parses_export_shape() {
        let json = r#"{
          "format": "stock-market-watchlist",
          "version": 1,
          "watchlist": [
            {"marketType": "CN", "symbol": "sh600519", "name": "贵州茅台", "label": "茅台"},
            {"marketType": "HK", "symbol": "hk700", "name": "腾讯控股"},
            {"marketType": "PM", "symbol": "hf_xau", "name": "伦敦金"}
          ]
        }"#;
        let items = parse(json).expect("parse");
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].symbol, "600519");
        assert_eq!(items[0].label.as_deref(), Some("茅台"));
        assert_eq!(items[1].symbol, "00700");
        assert_eq!(items[2].symbol, "XAU");
        assert_eq!(items[2].market_type(), Some(Market::Pm));
    }

    #[test]
    fn rejects_broken_json() {
        assert!(parse("not json").is_none());
        assert!(parse("{}").is_none());
        assert_eq!(parse("{\"items\":[]}").unwrap().len(), 0);
    }

    #[test]
    fn skips_invalid_entries() {
        let json = r#"{"items":[
            {"market":"CN","symbol":"12345","name":"坏代码"},
            {"market":"CN","symbol":"600519","name":"好代码"}
        ]}"#;
        let items = parse(json).expect("parse");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].symbol, "600519");
    }
}
