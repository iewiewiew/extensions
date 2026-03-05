//! 行情窗页面协议：ready / 搜索 / 增删 / 排序 / 导入导出。

use openidea_plugin::mock::MockHost;
use openidea_plugin::views::ViewEvent;
use openidea_plugin::views::Views;
use openidea_plugin::HttpResponse;
use openidea_stock_market::StockMarket;
use serde_json::Value;

const VIEW: &str = "watchlist";

fn quotes_fixture() -> Vec<u8> {
    include_bytes!("../tests/fixtures/quotes.gbk").to_vec()
}

fn suggest_fixture() -> Vec<u8> {
    include_bytes!("../tests/fixtures/suggest.gbk").to_vec()
}

fn host_with_data() -> MockHost {
    let host = MockHost::install().with_capabilities(&["storage", "net:hq.sinajs.cn", "net:suggest3.sinajs.cn"]);
    host.on_fetch(|request| {
        let body = if request.url.contains("suggest3") {
            suggest_fixture()
        } else {
            quotes_fixture()
        };
        Ok(HttpResponse {
            status: 200,
            headers: vec![],
            body,
        })
    });
    host
}

fn send(plugin: &mut StockMarket, host: &MockHost, payload: Value) {
    plugin
        .handle(VIEW, ViewEvent::Message(payload.to_string()), &host.invocation())
        .expect("handle message");
}

fn last_message(host: &MockHost, op: &str) -> Option<Value> {
    let messages = host.view_messages();
    let mut found = None;
    for (view, text) in messages {
        if view != VIEW {
            continue;
        }
        let Ok(value) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        if value.get("op").and_then(Value::as_str) == Some(op) {
            found = Some(value);
        }
    }
    found
}

#[test]
fn ready_pushes_snapshot_with_quotes_and_config() {
    let host = host_with_data();
    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"ready"}));

    let snapshot = last_message(&host, "snapshot").expect("snapshot");
    assert_eq!(snapshot["watchlist"].as_array().unwrap().len(), 4);
    assert_eq!(snapshot["quotes"].as_array().unwrap().len(), 4);
    assert_eq!(snapshot["config"]["refreshInterval"], 15);
    assert!(snapshot["trading"].is_boolean());
    assert!(snapshot["fetchedAt"].as_str().unwrap().contains(':'));
    assert!(snapshot["error"].is_null());
}

#[test]
fn search_returns_suggestions() {
    let host = host_with_data();
    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"ready"}));
    send(&mut plugin, &host, serde_json::json!({"op":"search","query":"茅台"}));

    let results = last_message(&host, "searchResults").expect("searchResults");
    let items = results["items"].as_array().unwrap();
    assert!(!items.is_empty());
    assert!(items
        .iter()
        .any(|item| item["symbol"] == "600519" && item["name"] == "贵州茅台"));
}

#[test]
fn search_without_network_falls_back_to_code() {
    let host = MockHost::install().with_capabilities(&["storage"]);
    host.fail_fetch(Some(openidea_plugin::Error::Denied("net:suggest3.sinajs.cn".into())));
    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"search","query":"600519"}));

    let results = last_message(&host, "searchResults").expect("searchResults");
    assert_eq!(results["items"][0]["symbol"], "600519");
}

#[test]
fn add_and_remove_roundtrip() {
    let host = host_with_data();
    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"ready"}));
    send(
        &mut plugin,
        &host,
        serde_json::json!({"op":"add","market":"HK","symbol":"700","name":"腾讯控股"}),
    );

    let after_add = last_message(&host, "snapshot").expect("snapshot after add");
    let watchlist = after_add["watchlist"].as_array().unwrap();
    let hk = watchlist
        .iter()
        .find(|item| item["market"] == "HK")
        .expect("HK entry");
    assert_eq!(hk["symbol"], "00700");
    assert_eq!(watchlist.len(), 5, "新增港股后共 5 只");

    send(&mut plugin, &host, serde_json::json!({"op":"remove","key":"PM:XAU"}));
    let after_remove = last_message(&host, "snapshot").expect("snapshot after remove");
    assert_eq!(after_remove["watchlist"].as_array().unwrap().len(), 4);
    assert_eq!(after_remove["notice"], "已删除 XAU");
}

#[test]
fn reorder_applies_key_order() {
    let host = host_with_data();
    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"ready"}));
    send(
        &mut plugin,
        &host,
        serde_json::json!({
            "op":"reorder",
            "keys":["PM:XAU","CN:600036","PM:AU9999","CN:000001"]
        }),
    );

    let snapshot = last_message(&host, "snapshot").expect("snapshot");
    let symbols: Vec<&str> = snapshot["watchlist"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["symbol"].as_str().unwrap())
        .collect();
    assert_eq!(symbols, ["XAU", "600036", "AU9999", "000001"]);
}

#[test]
fn export_then_import_into_fresh_host() {
    let host = host_with_data();
    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"ready"}));
    send(&mut plugin, &host, serde_json::json!({"op":"export"}));

    let exported = last_message(&host, "exportData").expect("exportData");
    let json = exported["json"].as_str().unwrap().to_string();
    let parsed: Value = serde_json::from_str(&json).unwrap();
    assert_eq!(parsed["format"], "stock-market-watchlist");
    assert_eq!(parsed["watchlist"].as_array().unwrap().len(), 4);

    let fresh = host_with_data();
    let mut other = StockMarket::default();
    send(&mut other, &fresh, serde_json::json!({"op":"import","json":json}));
    let snapshot = last_message(&fresh, "snapshot").expect("snapshot after import");
    assert_eq!(snapshot["watchlist"].as_array().unwrap().len(), 4);
    assert!(
        snapshot["notice"].as_str().unwrap().contains("导入 4 只"),
        "notice: {}",
        snapshot["notice"]
    );
}

#[test]
fn import_reports_invalid_document() {
    let host = host_with_data();
    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"import","json":"not json"}));

    let snapshot = last_message(&host, "snapshot").expect("snapshot");
    assert!(snapshot["notice"]
        .as_str()
        .unwrap()
        .contains("导入失败"));
}

#[test]
fn snapshot_includes_usd_cny_for_precious_metal() {
    let host = MockHost::install().with_capabilities(&["storage", "net:hq.sinajs.cn"]);
    host.on_fetch(|_request| {
        Ok(HttpResponse {
            status: 200,
            headers: vec![],
            body: include_bytes!("../tests/fixtures/quotes-usdcny.gbk").to_vec(),
        })
    });
    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"ready"}));

    let snapshot = last_message(&host, "snapshot").expect("snapshot");
    let rate = snapshot["usdCny"].as_f64().expect("usdCny");
    assert!((rate - 6.66885).abs() < 0.001, "rate: {rate}");
}

#[test]
fn chart_request_returns_minute_points() {
    let host = MockHost::install().with_capabilities(&[
        "storage",
        "net:hq.sinajs.cn",
        "net:push2his.eastmoney.com",
    ]);
    host.on_fetch(|request| {
        let body = match request.url.as_str() {
            url if url.contains("push2his") => {
                include_bytes!("../tests/fixtures/trends.json").to_vec()
            }
            _ => include_bytes!("../tests/fixtures/quotes-usdcny.gbk").to_vec(),
        };
        Ok(HttpResponse { status: 200, headers: vec![], body })
    });

    let mut plugin = StockMarket::default();
    send(&mut plugin, &host, serde_json::json!({"op":"ready"}));
    send(
        &mut plugin,
        &host,
        serde_json::json!({"op":"chart","key":"CN:600519","kind":"minute"}),
    );

    let chart = last_message(&host, "chartData").expect("chartData");
    assert_eq!(chart["kind"], "minute");
    assert_eq!(chart["name"], "贵州茅台");
    assert!((chart["preClose"].as_f64().unwrap() - 1485.0).abs() < 0.001);
    assert!(chart["points"].as_array().unwrap().len() > 100);
}

#[test]
fn chart_request_returns_candles() {
    let host = MockHost::install().with_capabilities(&[
        "storage",
        "net:push2his.eastmoney.com",
    ]);
    host.on_fetch(|_request| {
        Ok(HttpResponse {
            status: 200,
            headers: vec![],
            body: include_bytes!("../tests/fixtures/kline-day.json").to_vec(),
        })
    });
    let mut plugin = StockMarket::default();
    send(
        &mut plugin,
        &host,
        serde_json::json!({"op":"chart","key":"CN:600519","kind":"day"}),
    );
    let chart = last_message(&host, "chartData").expect("chartData");
    assert_eq!(chart["kind"], "day");
    assert_eq!(chart["candles"].as_array().unwrap().len(), 60);
}
