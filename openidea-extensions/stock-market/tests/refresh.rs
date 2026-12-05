//! 用 SDK 的 mock host 跑通「刷新」链路：取数 → 解码 → 解析 → 缓存 → 状态栏。

use openidea_plugin::mock::MockHost;
use openidea_plugin::{HttpResponse, Plugin};
use openidea_stock_market::StockMarket;

fn fixture() -> Vec<u8> {
    include_bytes!("../tests/fixtures/quotes.gbk").to_vec()
}

#[test]
fn refresh_updates_status_bar_and_cache() {
    let host = MockHost::install().with_capabilities(&["storage", "net:hq.sinajs.cn", "net:suggest3.sinajs.cn"]);
    host.on_fetch(|request| {
        assert!(
            request.url.starts_with("https://hq.sinajs.cn/list="),
            "unexpected url {}",
            request.url
        );
        let referer = request
            .headers
            .iter()
            .find(|(name, _)| name.eq_ignore_ascii_case("referer"))
            .map(|(_, value)| value.as_str());
        assert_eq!(referer, Some("https://finance.sina.com.cn/"));
        Ok(HttpResponse {
            status: 200,
            headers: vec![],
            body: fixture(),
        })
    });

    let mut plugin = StockMarket::default();
    plugin
        .run_command("refresh", &host.invocation(), None)
        .expect("refresh");

    let status = host.status_items();
    let item = status.get("quote").expect("status bar item");
    assert!(item.text.contains("上证"), "status text: {}", item.text);
    assert!(
        item.text.contains('▲') || item.text.contains('▼') || item.text.contains('—'),
        "status text: {}",
        item.text
    );
    assert_eq!(item.command.as_deref(), Some("show"));

    assert!(host.storage().contains_key("cache.v1"), "cache missing");
    let cached = host.storage().get("cache.v1").cloned().unwrap();
    assert!(cached.contains("\"name\":\"上证指数\""), "cache: {cached}");

    let notifications = host.notifications();
    assert_eq!(notifications.len(), 1);
    assert!(notifications[0].body.contains("2/4"), "body: {}", notifications[0].body);
}

#[test]
fn refresh_denied_network_keeps_watchlist() {
    let host = MockHost::install().with_capabilities(&["storage"]);
    host.fail_fetch(Some(openidea_plugin::Error::Denied("net:hq.sinajs.cn".into())));

    let mut plugin = StockMarket::default();
    plugin
        .run_command("refresh", &host.invocation(), None)
        .expect("refresh degrades");

    assert!(host.storage().contains_key("watch.v1"), "seed watchlist should exist");
    let notifications = host.notifications();
    assert_eq!(notifications.len(), 1);
    assert!(
        notifications[0].body.contains("hq.sinajs.cn"),
        "body should mention the capability: {}",
        notifications[0].body
    );
}

#[test]
fn unknown_command_is_an_error() {
    let host = MockHost::install().with_capabilities(&["storage"]);
    let mut plugin = StockMarket::default();
    assert!(plugin.run_command("nope", &host.invocation(), None).is_err());
}
