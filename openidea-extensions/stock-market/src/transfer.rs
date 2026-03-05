//! 自选股导入导出：与三端共用的 `stock-market-watchlist` v1 格式。

use crate::market::{canonical, Market};
use crate::store::WatchItem;
use serde_json::Value;

pub const FORMAT: &str = "stock-market-watchlist";
pub const VERSION: u32 = 1;
pub const MAX_ITEMS: usize = 500;

#[derive(Debug, Default)]
pub struct ImportOutcome {
    pub items: Vec<WatchItem>,
    pub invalid: usize,
    pub duplicates: usize,
    pub truncated: usize,
}

/// 解析三端导出文件（也接受旧版 Chrome 的 `watchlist` 数组）。
pub fn import(raw: &str) -> Result<ImportOutcome, String> {
    let value: Value = serde_json::from_str(raw).map_err(|error| format!("JSON 解析失败：{error}"))?;
    let array = value
        .get("watchlist")
        .or_else(|| value.get("items"))
        .and_then(Value::as_array)
        .ok_or("JSON 需要包含 watchlist 数组")?;

    let mut outcome = ImportOutcome::default();
    for entry in array {
        if outcome.items.len() >= MAX_ITEMS {
            outcome.truncated += 1;
            continue;
        }
        let explicit_market = entry
            .get("marketType")
            .or_else(|| entry.get("market"))
            .and_then(Value::as_str)
            .and_then(Market::parse);
        let explicit_symbol = entry.get("symbol").and_then(Value::as_str);
        // 新版带 marketType + symbol；旧版 Chrome 只有 `code`（如 sh600519）。
        let candidate = match (explicit_market, explicit_symbol) {
            (Some(market), Some(raw_symbol)) => {
                canonical(market, raw_symbol).map(|symbol| (market, symbol))
            }
            _ => entry
                .get("code")
                .and_then(Value::as_str)
                .and_then(crate::market::infer),
        };
        let Some((market, symbol)) = candidate else {
            outcome.invalid += 1;
            continue;
        };
        let name = entry
            .get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or(&symbol)
            .to_string();
        let label = entry
            .get("label")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);

        if outcome
            .items
            .iter()
            .any(|item| item.market == market.as_str() && item.symbol == symbol)
        {
            outcome.duplicates += 1;
            continue;
        }
        outcome.items.push(WatchItem {
            market: market.as_str().to_string(),
            symbol,
            name,
            label,
        });
    }
    Ok(outcome)
}

/// 导出成三端可直接导入的 JSON。
pub fn export(items: &[WatchItem]) -> String {
    let watchlist: Vec<Value> = items
        .iter()
        .map(|item| {
            let mut row = serde_json::json!({
                "marketType": item.market,
                "symbol": item.symbol,
                "name": item.name,
                "showAmplitude": false,
            });
            if let Some(label) = item.label.as_deref().filter(|value| !value.trim().is_empty()) {
                row["label"] = Value::String(label.to_string());
            }
            row
        })
        .collect();
    serde_json::json!({
        "format": FORMAT,
        "version": VERSION,
        "exportedAt": crate::session::iso8601_utc(),
        "watchlist": watchlist,
    })
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imports_v1_fixture() {
        let raw = include_str!("../../../docs/fixtures/watchlist-v1.json");
        let outcome = import(raw).expect("import");
        assert!(!outcome.items.is_empty());
        assert_eq!(outcome.invalid, 0);
        assert_eq!(outcome.duplicates, 0);
        assert!(outcome.items.iter().any(|item| item.symbol == "000001"));
    }

    #[test]
    fn imports_chrome_legacy_fixture() {
        let raw = include_str!("../../../docs/fixtures/watchlist-chrome-legacy.json");
        let outcome = import(raw).expect("import legacy");
        assert!(!outcome.items.is_empty(), "legacy 应能导入");
    }

    #[test]
    fn rejects_broken_documents() {
        assert!(import("not json").is_err());
        assert!(import("{}").is_err());
        assert!(import(r#"{"watchlist":{}}"#).is_err());
    }

    #[test]
    fn counts_invalid_duplicates_and_truncation() {
        let json = format!(
            r#"{{"watchlist":[
                {{"marketType":"CN","symbol":"600519","name":"贵州茅台"}},
                {{"marketType":"CN","symbol":"600519","name":"重复"}},
                {{"marketType":"HK","symbol":"apple","name":"坏代码"}},
                {{"marketType":"??","symbol":"600519","name":"坏市场"}}
            ]}}"#
        );
        let outcome = import(&json).expect("import");
        assert_eq!(outcome.items.len(), 1);
        assert_eq!(outcome.duplicates, 1);
        assert_eq!(outcome.invalid, 2);
    }

    #[test]
    fn truncates_at_limit() {
        let rows: Vec<String> = (0..MAX_ITEMS + 3)
            .map(|i| format!(r#"{{"marketType":"HK","symbol":"{i:05}","name":"港股{i}"}}"#))
            .collect();
        let json = format!(r#"{{"watchlist":[{}]}}"#, rows.join(","));
        let outcome = import(&json).expect("import");
        assert_eq!(outcome.items.len(), MAX_ITEMS);
        assert_eq!(outcome.truncated, 3);
    }

    #[test]
    fn export_roundtrips_through_import() {
        let items = crate::store::seed();
        let json = export(&items);
        let outcome = import(&json).expect("re-import");
        assert_eq!(outcome.items, items);
    }
}
