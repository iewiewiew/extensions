//! 股市行情插件：命令、行情窗页面协议、状态栏与缓存。

mod chart;
mod format;
mod market;
mod quote;
mod session;
mod sina;
mod store;
mod transfer;

use market::Market;
use openidea_plugin::views::{View, ViewEvent, Viewport, Views};
use openidea_plugin::{
    host, register_plugin, Error, Event, HttpRequest, Invocation, NotificationLevel, Plugin, StatusItem,
};
use quote::Quote;
use serde_json::{json, Value};
use store::WatchItem;
use std::collections::HashMap;

const VIEW: &str = "watchlist";
const STATUS_ITEM: &str = "quote";
const TITLE: &str = "股市行情";

#[derive(Default)]
pub struct StockMarket;

/// 一次成功取数的结果。
struct Fetched {
    quotes: Vec<Quote>,
    updated: usize,
    stamp: String,
    usd_cny: Option<f64>,
}

impl Plugin for StockMarket {
    fn handle_events(&mut self, events: &[Event], _ctx: &Invocation) {
        if events.contains(&Event::Scheduled)
            && host::setting_bool("autoRefresh").unwrap_or(true)
            && store::load().map(|items| any_open(&items)).unwrap_or(false)
        {
            if let Err(error) = self.respond(true, None) {
                host::log(openidea_plugin::LogLevel::Warn, &format!("后台刷新失败：{error}"));
            }
        }
    }

    fn run_command(
        &mut self,
        id: &str,
        _ctx: &Invocation,
        _arg: Option<&str>,
    ) -> Result<Option<String>, Error> {
        match id {
            "refresh" => self.command_refresh(),
            "show" => {
                self.reveal();
                Ok(None)
            }
            "add" => self.command_add(),
            "remove" => self.command_remove(),
            "import" => {
                self.reveal();
                notify(NotificationLevel::Info, "在行情窗工具栏点「导入」，选择其它三端导出的 JSON");
                Ok(None)
            }
            "export" => {
                self.reveal();
                notify(NotificationLevel::Info, "在行情窗工具栏点「导出」，写出 stock-market-watchlist JSON");
                Ok(None)
            }
            other => Err(format!("unknown command {other}").into()),
        }
    }
}

impl Views for StockMarket {
    fn render(
        &mut self,
        _view: &str,
        _viewport: Option<Viewport>,
        _ctx: &Invocation,
    ) -> Result<View, Error> {
        // 行情窗是 WebView 页面，这里只是注册视图导出以便接收页面消息。
        Ok(View::message("行情窗由 WebView 页面渲染"))
    }

    fn handle(&mut self, _view: &str, event: ViewEvent, _ctx: &Invocation) -> Result<(), Error> {
        if let ViewEvent::Message(text) = event {
            if let Err(error) = self.on_message(&text) {
                host::log(
                    openidea_plugin::LogLevel::Warn,
                    &format!("行情窗消息处理失败：{error}"),
                );
            }
        }
        Ok(())
    }
}

impl StockMarket {
    fn reveal(&self) {
        if let Err(error) = host::reveal_view(VIEW) {
            notify(NotificationLevel::Warning, &format!("打不开行情窗：{error}"));
        }
    }

    fn command_refresh(&mut self) -> Result<Option<String>, Error> {
        match self.do_fetch() {
            Ok((items, fetched)) => {
                let message = if fetched.updated == 0 {
                    format!("行情未更新：接口没有返回可用价格（{}）", fetched.stamp)
                } else {
                    format!(
                        "已更新 {}/{} 只，行情时间 {}",
                        fetched.updated,
                        fetched.quotes.len(),
                        fetched.stamp
                    )
                };
                notify(NotificationLevel::Info, &message);
                let quotes = quote::values(&fetched.quotes);
                self.push_snapshot(&items, quotes, fetched.stamp, fetched.usd_cny, None, None);
            }
            Err(error) => {
                notify(NotificationLevel::Warning, &format!("行情请求失败：{error}"));
                let items = store::load()?;
                let (quotes, stamp, usd_cny) = cached_values();
                self.push_snapshot(&items, quotes, stamp, usd_cny, Some(error), None);
            }
        }
        Ok(None)
    }

    fn command_add(&mut self) -> Result<Option<String>, Error> {
        let Some(input) = host::input("代码 / 名称（600519、00700、AAPL、XAU、茅台）", None)? else {
            return Ok(None);
        };
        let query = input.trim();
        if query.is_empty() {
            return Ok(None);
        }
        let candidate = resolve(query);
        let Some((market, symbol, name)) = candidate else {
            notify(NotificationLevel::Warning, &format!("没有找到「{query}」，换个代码或名称试试"));
            return Ok(None);
        };
        match self.persist_add(market, &symbol, &name)? {
            Added::Added => {
                notify(NotificationLevel::Info, &format!("已添加 {name}（{symbol}）"));
                self.respond(true, None)?;
            }
            Added::Duplicate => notify(NotificationLevel::Info, &format!("{name} 已在自选中")),
            Added::Invalid => notify(NotificationLevel::Warning, "代码格式不对"),
        }
        Ok(None)
    }

    fn command_remove(&mut self) -> Result<Option<String>, Error> {
        let Some(input) = host::input("要删除的代码（如 600519、00700、AAPL、XAU）", None)? else {
            return Ok(None);
        };
        let Some((market, symbol)) = market::infer(input.trim()) else {
            notify(NotificationLevel::Warning, "代码格式不对");
            return Ok(None);
        };
        let mut items = store::load()?;
        let before = items.len();
        items.retain(|item| !(item.market == market.as_str() && item.symbol == symbol));
        if items.len() == before {
            notify(NotificationLevel::Info, &format!("自选里没有 {symbol}"));
            return Ok(None);
        }
        store::save(&items)?;
        notify(NotificationLevel::Info, &format!("已删除 {symbol}"));
        self.respond(true, None)?;
        Ok(None)
    }

    fn on_message(&mut self, raw: &str) -> Result<(), Error> {
        let Ok(value) = serde_json::from_str::<Value>(raw) else {
            return Ok(());
        };
        let op = value.get("op").and_then(Value::as_str).unwrap_or_default();
        match op {
            "ready" | "refresh" => self.respond(true, None)?,
            "search" => self.search(value.get("query").and_then(Value::as_str).unwrap_or_default())?,
            "add" => {
                let market = value
                    .get("market")
                    .and_then(Value::as_str)
                    .and_then(Market::parse);
                let symbol = value.get("symbol").and_then(Value::as_str).unwrap_or_default();
                let name = value.get("name").and_then(Value::as_str).unwrap_or_default();
                match market {
                    Some(market) => match self.persist_add(market, symbol, name)? {
                        Added::Added => self.respond(true, Some(format!("已添加 {name}")))?,
                        Added::Duplicate => self.respond(false, Some(format!("{name} 已在自选中")))?,
                        Added::Invalid => self.respond(false, Some("代码格式不对".into()))?,
                    },
                    None => self.respond(false, Some("未知市场".into()))?,
                }
            }
            "remove" => {
                let key = value.get("key").and_then(Value::as_str).unwrap_or_default();
                if let Some((market, symbol)) = split_key(key) {
                    let mut items = store::load()?;
                    items.retain(|item| !(item.market == market.as_str() && item.symbol == symbol));
                    store::save(&items)?;
                    self.respond(true, Some(format!("已删除 {symbol}")))?;
                }
            }
            "reorder" => {
                let keys: Vec<String> = value
                    .get("keys")
                    .and_then(Value::as_array)
                    .map(|array| {
                        array
                            .iter()
                            .filter_map(Value::as_str)
                            .map(str::to_string)
                            .collect()
                    })
                    .unwrap_or_default();
                if !keys.is_empty() {
                    let items = store::load()?;
                    let reordered = reorder_items(&items, &keys);
                    store::save(&reordered)?;
                    self.respond(false, None)?;
                }
            }
            "import" => {
                let text = value.get("json").and_then(Value::as_str).unwrap_or_default();
                self.import(text)?;
            }
            "export" => {
                let items = store::load()?;
                let payload = json!({ "op": "exportData", "json": transfer::export(&items) }).to_string();
                let _ = host::post_view_message(VIEW, &payload);
            }
            "chart" => {
                let key = value.get("key").and_then(Value::as_str).unwrap_or_default();
                let kind = value.get("kind").and_then(Value::as_str).unwrap_or("minute");
                self.chart(key, kind)?;
            }
            "open" => {
                let key = value.get("key").and_then(Value::as_str).unwrap_or_default();
                if let Some((market, symbol)) = split_key(key) {
                    if let Some(url) = page_url(market, &symbol) {
                        let _ = host::open_url(&url);
                    } else {
                        let _ = host::post_view_message(
                            VIEW,
                            &json!({"op":"notice","text":"贵金属没有对应的详情页"}).to_string(),
                        );
                    }
                }
            }
            _ => {}
        }
        Ok(())
    }

    fn chart(&self, key: &str, kind: &str) -> Result<(), Error> {
        let Some((market, symbol)) = split_key(key) else {
            return Ok(());
        };
        if market == Market::Pm {
            self.page_notice("贵金属没有分时/K 线，价格在图例里看涨跌即可");
            return Ok(());
        }
        // 美股要依次试 NASDAQ/NYSE/AMEX，可能超过 5 秒的单次预算，用任务延长。
        let _task = host::begin_task("加载图表", true);
        let klt = match kind {
            "week" => 102,
            "month" => 103,
            _ => 101,
        };
        let lmt = match kind {
            "week" => 60,
            "month" => 36,
            _ => 60,
        };
        for secid in market::em_secids(market, &symbol) {
            let url = if kind == "minute" {
                TRENDS_URL.replace("{secid}", &secid)
            } else {
                KLINE_URL
                    .replace("{secid}", &secid)
                    .replace("{klt}", &klt.to_string())
                    .replace("{lmt}", &lmt.to_string())
            };
            let Ok(body) = fetch_text(&url) else {
                continue;
            };
            if kind == "minute" {
                if let Some(data) = chart::parse_trends(&body) {
                    let points: Vec<Value> = data
                        .points
                        .iter()
                        .map(|(time, price)| json!({ "t": time, "p": price }))
                        .collect();
                    let payload = json!({
                        "op": "chartData",
                        "key": key,
                        "kind": "minute",
                        "name": data.name,
                        "preClose": data.pre_close,
                        "points": points,
                    })
                    .to_string();
                    let _ = host::post_view_message(VIEW, &payload);
                    return Ok(());
                }
            } else if let Some(data) = chart::parse_kline(&body) {
                let candles: Vec<Value> = data
                    .candles
                    .iter()
                    .map(|candle| {
                        json!({
                            "t": candle.date,
                            "o": candle.open,
                            "c": candle.close,
                            "h": candle.high,
                            "l": candle.low,
                        })
                    })
                    .collect();
                let payload = json!({
                    "op": "chartData",
                    "key": key,
                    "kind": kind,
                    "name": data.name,
                    "candles": candles,
                })
                .to_string();
                let _ = host::post_view_message(VIEW, &payload);
                return Ok(());
            }
        }
        self.page_notice("图表数据不可用：检查 push2his.eastmoney.com 网络授权");
        Ok(())
    }

    fn page_notice(&self, text: &str) {
        let _ = host::post_view_message(VIEW, &json!({"op":"notice","text":text}).to_string());
    }

    fn search(&mut self, keyword: &str) -> Result<(), Error> {
        let keyword = keyword.trim();
        if keyword.is_empty() {
            return Ok(());
        }
        let mut items: Vec<Value> = Vec::new();
        let mut seen = std::collections::HashSet::new();

        if let Some((market, symbol)) = market::infer(keyword) {
            seen.insert(format!("{}:{}", market.as_str(), symbol));
            items.push(json!({
                "market": market.as_str(),
                "symbol": symbol,
                "name": symbol,
            }));
        }

        match sina_suggest(keyword) {
            Ok(results) => {
                for result in results {
                    let key = format!("{}:{}", result.market.as_str(), result.symbol);
                    if seen.insert(key) {
                        items.push(json!({
                            "market": result.market.as_str(),
                            "symbol": result.symbol,
                            "name": result.name,
                        }));
                    }
                }
            }
            Err(error) => {
                if items.is_empty() {
                    let payload = json!({
                        "op": "notice",
                        "text": format!("搜索不可用：{error}（可直接输入代码）"),
                    })
                    .to_string();
                    let _ = host::post_view_message(VIEW, &payload);
                    return Ok(());
                }
            }
        }

        let payload = json!({ "op": "searchResults", "query": keyword, "items": items }).to_string();
        let _ = host::post_view_message(VIEW, &payload);
        Ok(())
    }

    fn persist_add(&mut self, market: Market, symbol: &str, name: &str) -> Result<Added, Error> {
        let Some(symbol) = market::canonical(market, symbol) else {
            return Ok(Added::Invalid);
        };
        let mut items = store::load()?;
        if items
            .iter()
            .any(|item| item.market == market.as_str() && item.symbol == symbol)
        {
            return Ok(Added::Duplicate);
        }
        let name = name.trim();
        items.push(WatchItem {
            market: market.as_str().to_string(),
            symbol: symbol.clone(),
            name: if name.is_empty() { symbol } else { name.to_string() },
            label: None,
        });
        store::save(&items)?;
        Ok(Added::Added)
    }

    fn import(&mut self, text: &str) -> Result<(), Error> {
        let outcome = match transfer::import(text) {
            Ok(outcome) => outcome,
            Err(error) => {
                self.respond(false, Some(format!("导入失败：{error}")))?;
                return Ok(());
            }
        };
        // 全新安装时不要用内置示例顶掉导入内容，只读已有存储。
        let mut items = store::load_stored()?.unwrap_or_default();
        let mut added = 0usize;
        let mut skipped = outcome.duplicates;
        for entry in outcome.items {
            if items
                .iter()
                .any(|item| item.market == entry.market && item.symbol == entry.symbol)
            {
                skipped += 1;
                continue;
            }
            items.push(entry);
            added += 1;
        }
        store::save(&items)?;
        let notice = format!(
            "导入 {added} 只，跳过 {skipped} 只重复，忽略 {} 条无效{}",
            outcome.invalid,
            if outcome.truncated > 0 {
                format!("，超出 {} 条上限", transfer::MAX_ITEMS)
            } else {
                String::new()
            }
        );
        self.respond(true, Some(notice))?;
        Ok(())
    }

    fn respond(&mut self, want_fetch: bool, notice: Option<String>) -> Result<(), Error> {
        if want_fetch {
            match self.do_fetch() {
                Ok((items, fetched)) => {
                    let quotes = quote::values(&fetched.quotes);
                    self.push_snapshot(&items, quotes, fetched.stamp, fetched.usd_cny, None, notice);
                }
                Err(error) => {
                    let items = store::load()?;
                    let (quotes, stamp, usd_cny) = cached_values();
                    self.push_snapshot(&items, quotes, stamp, usd_cny, Some(format!("行情请求失败，显示缓存：{error}")), notice);
                }
            }
        } else {
            let items = store::load()?;
            let (quotes, stamp, usd_cny) = cached_values();
            self.push_snapshot(&items, quotes, stamp, usd_cny, None, notice);
        }
        Ok(())
    }

    fn do_fetch(&mut self) -> Result<(Vec<WatchItem>, Fetched), String> {
        let items = store::load().map_err(|error| error.to_string())?;
        let fetched = fetch_quotes(&items)?;
        store::save_cache(&quote::to_json(&fetched.quotes, &fetched.stamp, fetched.usd_cny))
            .map_err(|error| error.to_string())?;
        self.update_status(&items, &fetched.quotes);
        Ok((items, fetched))
    }

    fn push_snapshot(
        &self,
        items: &[WatchItem],
        quotes: Vec<Value>,
        fetched_at: String,
        usd_cny: Option<f64>,
        error: Option<String>,
        notice: Option<String>,
    ) {
        let payload = snapshot_json(items, quotes, fetched_at, usd_cny, error, notice);
        if let Err(_error) = host::post_view_message(VIEW, &payload) {
            // 页面关掉时投递失败是正常情况，不必打扰用户。
        }
    }

    fn update_status(&self, items: &[WatchItem], quotes: &[Quote]) {
        let wanted = host::setting_string("statusSymbol").unwrap_or_default();
        let picked = if wanted.trim().is_empty() {
            quotes.first()
        } else {
            quotes.iter().find(|quote| {
                quote.symbol.eq_ignore_ascii_case(wanted.trim())
                    || quote.sina_code.eq_ignore_ascii_case(wanted.trim())
            })
        };
        let Some(quote) = picked else {
            return;
        };
        let text = format!(
            "{} {}",
            format::short_label(&quote.name, None),
            format::compact(quote.market, quote.price, quote.change_pct)
        );
        let mut tooltip = String::from("全部自选股行情\n名称  现价  涨跌幅");
        for (index, item) in items.iter().enumerate() {
            let name: String = format::short_label(&item.name, item.label.as_deref())
                .split_whitespace().collect::<Vec<_>>().join(" ").chars().take(12).collect();
            let (price, trend) = quotes.iter()
                .find(|quote| quote.market.as_str() == item.market && quote.symbol == item.symbol)
                .filter(|quote| quote.price.is_finite() && quote.price > 0.0)
                .map(|quote| (
                    format::price(quote.market, quote.price),
                    format!("{}{}", tooltip_trend_marker(quote.change_pct), format::pct(quote.change_pct)),
                ))
                .unwrap_or_else(|| ("—".into(), "—".into()));
            let line = format!("\n{name}  {price}  {trend}");
            if tooltip.len() + line.len() > 980 {
                tooltip.push_str(&format!("\n另有 {} 只，点击查看", items.len() - index));
                break;
            }
            tooltip.push_str(&line);
        }
        host::set_status_item(
            STATUS_ITEM,
            &StatusItem {
                text,
                tooltip: Some(tooltip),
                command: Some("show".to_string()),
            },
        );
    }
}

// 状态栏提示采用紧凑的红绿圆圈标记，持平不加标记。
fn tooltip_trend_marker(change_pct: f64) -> &'static str {
    match format::arrow(change_pct) {
        "▲" => "🔴",
        "▼" => "🟢",
        _ => "",
    }
}

enum Added {
    Added,
    Duplicate,
    Invalid,
}

fn notify(level: NotificationLevel, message: &str) {
    host::notify(level, TITLE, message);
}

fn split_key(key: &str) -> Option<(Market, String)> {
    let (market, symbol) = key.split_once(':')?;
    Some((Market::parse(market)?, symbol.to_string()))
}

fn reorder_items(items: &[WatchItem], keys: &[String]) -> Vec<WatchItem> {
    let mut reordered = Vec::with_capacity(items.len());
    for key in keys {
        if let Some((market, symbol)) = split_key(key) {
            if let Some(item) = items
                .iter()
                .find(|item| item.market == market.as_str() && item.symbol == symbol)
            {
                if !reordered
                    .iter()
                    .any(|kept: &WatchItem| kept.market == item.market && kept.symbol == item.symbol)
                {
                    reordered.push(item.clone());
                }
            }
        }
    }
    for item in items {
        if !reordered
            .iter()
            .any(|kept| kept.market == item.market && kept.symbol == item.symbol)
        {
            reordered.push(item.clone());
        }
    }
    reordered
}

const TRENDS_URL: &str = "https://push2his.eastmoney.com/api/qt/stock/trends2/get?secid={secid}&fields1=f1,f2,f3,f4,f5,f6,f7,f8&fields2=f51,f52,f53,f54,f55,f56,f57,f58&ndays=1&iscr=0";
const KLINE_URL: &str = "https://push2his.eastmoney.com/api/qt/stock/kline/get?secid={secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58&klt={klt}&fqt=1&end=20500101&lmt={lmt}";
fn fetch_quotes(items: &[WatchItem]) -> Result<Fetched, String> {
    if items.is_empty() {
        return Err("自选股为空".to_string());
    }
    let mut codes: Vec<String> = items
        .iter()
        .filter_map(|item| {
            let market = item.market_type()?;
            market::sina_code(market, &item.symbol)
        })
        .collect();
    let has_pm = items
        .iter()
        .filter_map(WatchItem::market_type)
        .any(|market| market == Market::Pm);
    if has_pm {
        codes.push("USDCNY".to_string());
    }
    let url = sina::quote_url(&codes).ok_or("没有可请求的标的代码")?;
    let mut request = HttpRequest::get(&url);
    request.headers = vec![("Referer".to_string(), sina::REFERER.to_string())];
    request.timeout_ms = Some(4000);

    let response = host::fetch(&request).map_err(|error| error.to_string())?;
    if response.status != 200 {
        return Err(format!("行情接口返回 HTTP {}", response.status));
    }

    let text = sina::decode_gbk(&response.body);
    let mut parsed: HashMap<String, Quote> = HashMap::new();
    let mut usd_cny = None;
    for (code, payload) in sina::quote_payloads(&text) {
        if code.eq_ignore_ascii_case("USDCNY") {
            usd_cny = quote::parse_usdcny(&payload);
            continue;
        }
        let Some((market, symbol)) = market::from_sina_code(&code) else {
            continue;
        };
        let Some(canonical) = market::sina_code(market, &symbol) else {
            continue;
        };
        if let Some(entry) = quote::parse(market, &symbol, &canonical, &payload) {
            parsed.insert(canonical, entry);
        }
    }

    let mut quotes = Vec::with_capacity(items.len());
    let mut updated = 0usize;
    for item in items {
        let Some(market) = item.market_type() else {
            continue;
        };
        let entry = market::sina_code(market, &item.symbol)
            .and_then(|code| parsed.get(&code).cloned())
            .unwrap_or_else(|| placeholder(item, market));
        if !entry.stale {
            updated += 1;
        }
        quotes.push(entry);
    }

    let stamp = quotes
        .iter()
        .find(|quote| !quote.stale)
        .map(|quote| format::quote_time(&quote.time))
        .unwrap_or_else(session::stamp);
    Ok(Fetched {
        quotes,
        updated,
        stamp,
        usd_cny,
    })
}

fn fetch_text(url: &str) -> Result<String, String> {
    let mut request = HttpRequest::get(url);
    request.timeout_ms = Some(4000);
    let response = host::fetch(&request).map_err(|error| error.to_string())?;
    if response.status != 200 {
        return Err(format!("HTTP {}", response.status));
    }
    Ok(String::from_utf8_lossy(&response.body).into_owned())
}

fn sina_suggest(keyword: &str) -> Result<Vec<sina::Suggest>, String> {
    let url = sina::suggest_url(keyword);
    let mut request = HttpRequest::get(&url);
    request.headers = vec![("Referer".to_string(), sina::REFERER.to_string())];
    request.timeout_ms = Some(3000);
    let response = host::fetch(&request).map_err(|error| error.to_string())?;
    if response.status != 200 {
        return Err(format!("搜索接口返回 HTTP {}", response.status));
    }
    Ok(sina::parse_suggest(&sina::decode_gbk(&response.body)))
}

fn resolve(query: &str) -> Option<(Market, String, String)> {
    if let Some((market, symbol)) = market::infer(query) {
        return Some((market, symbol.clone(), symbol));
    }
    let results = sina_suggest(query).ok()?;
    let first = results.into_iter().next()?;
    Some((first.market, first.symbol, first.name))
}

fn placeholder(item: &WatchItem, market: Market) -> Quote {
    Quote {
        market,
        symbol: item.symbol.clone(),
        sina_code: market::sina_code(market, &item.symbol).unwrap_or_default(),
        name: item.name.clone(),
        price: 0.0,
        prev_close: 0.0,
        open: 0.0,
        high: 0.0,
        low: 0.0,
        volume: 0.0,
        amount: 0.0,
        change: 0.0,
        change_pct: 0.0,
        time: String::new(),
        stale: true,
        unit: None,
    }
}

fn cached_values() -> (Vec<Value>, String, Option<f64>) {
    let Some(raw) = store::load_cache() else {
        return (Vec::new(), "—".to_string(), None);
    };
    let Ok(value) = serde_json::from_str::<Value>(&raw) else {
        return (Vec::new(), "—".to_string(), None);
    };
    let quotes = value
        .get("quotes")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let stamp = value
        .get("fetchedAt")
        .and_then(Value::as_str)
        .unwrap_or("—")
        .to_string();
    let usd_cny = value.get("usdCny").and_then(Value::as_f64);
    (quotes, stamp, usd_cny)
}

fn any_open(items: &[WatchItem]) -> bool {
    items
        .iter()
        .filter_map(WatchItem::market_type)
        .any(session::is_open_now)
}

fn config() -> Value {
    let interval = host::setting_number("refreshInterval")
        .map(|value| (value as u32).clamp(5, 300))
        .unwrap_or(5);
    json!({
        "refreshInterval": interval,
        "autoRefresh": host::setting_bool("autoRefresh").unwrap_or(true),
        "defaultMarket": host::setting_string("defaultMarket").unwrap_or_else(|| "CN".to_string()),
    })
}

fn snapshot_json(
    items: &[WatchItem],
    quotes: Vec<Value>,
    fetched_at: String,
    usd_cny: Option<f64>,
    error: Option<String>,
    notice: Option<String>,
) -> String {
    let watchlist: Vec<Value> = items
        .iter()
        .map(|item| {
            json!({
                "market": item.market,
                "symbol": item.symbol,
                "name": item.name,
                "label": item.label,
            })
        })
        .collect();
    json!({
        "op": "snapshot",
        "fetchedAt": fetched_at,
        "trading": any_open(items),
        "config": config(),
        "watchlist": watchlist,
        "quotes": quotes,
        "usdCny": usd_cny,
        "error": error,
        "notice": notice,
    })
    .to_string()
}

fn page_url(market: Market, symbol: &str) -> Option<String> {
    match market {
        Market::Cn => market::sina_code(market, symbol).map(|code| {
            format!("https://finance.sina.com.cn/realstock/company/{code}/nc.shtml")
        }),
        Market::Hk => Some(format!(
            "https://stock.finance.sina.com.cn/hkstock/quotes/{symbol}.html"
        )),
        Market::Us => Some(format!(
            "https://stock.finance.sina.com.cn/usstock/quotes/{symbol}.html"
        )),
        Market::Pm => None,
    }
}

register_plugin!(StockMarket, views);
