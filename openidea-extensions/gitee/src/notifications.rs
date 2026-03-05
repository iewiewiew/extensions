use super::{authorized, field, query_value, request, send_authenticated, ORIGIN, PAGE_SIZE};
use openidea_plugin::{host, Error, HttpRequest, NotificationLevel};
use serde_json::{json, Value};
use std::collections::HashMap;

#[derive(Default)]
pub(super) struct Inbox {
    links: HashMap<String, String>,
    latest: Option<(String, u64)>,
}

fn web_link(row: &Value) -> String {
    let link = field(row, "html_url");
    if link.starts_with("https://gitee.com/") && !link.chars().any(char::is_control) {
        link.to_owned()
    } else {
        format!("{ORIGIN}/notifications")
    }
}

fn fetch_notifications(path: &str) -> Result<Value, Error> {
    let (_, response) = request(&format!("{ORIGIN}/api/v5/notifications/{path}"))?;
    match response.status {
        200 => serde_json::from_slice(&response.body).map_err(|_| "无法解析通知。".into()),
        401 | 403 => Err("请检查 Gitee 私人令牌的通知访问权限。".into()),
        status => Err(format!("加载通知失败（HTTP {status}）。").into()),
    }
}

// total_count 必须来自带时间条件的同一查询，不能使用账号历史总数。
fn threads(boundary: &str, history: bool, related: bool, page: u32) -> Result<(Value, u64), Error> {
    if boundary.is_empty() {
        return Err("缺少通知时间范围。".into());
    }
    let range = if history { "before" } else { "since" };
    let participating = if related { "&participating=true" } else { "" };
    let path = format!("threads?unread=true&page={page}&per_page={PAGE_SIZE}&{range}={}{participating}",
        query_value(boundary));
    let data = fetch_notifications(&path)?;
    let rows = data["list"].as_array().ok_or("无法解析通知列表。")?;
    let unread = rows.iter().filter(|row| row["unread"] == true).count() as u64;
    let count = if page == 1 && rows.len() < PAGE_SIZE {
        unread
    } else {
        data["total_count"].as_u64().unwrap_or(unread)
    };
    Ok((data, count))
}

impl Inbox {
    pub fn handle(&mut self, message: &Value) -> Result<Value, Error> {
        if !host::secret_is_set("token") {
            return Err("请先配置 Gitee 私人令牌。".into());
        }
        let id = field(message, "id");
        if matches!(field(message, "action"), "open" | "read") {
            let link = self.links.get(id).ok_or("通知已更新，请刷新。")?;
            if message["action"] == "open" {
                host::open_url(link)?;
                return Ok(Value::Null);
            }
            let mut req = authorized(HttpRequest::post(
                &format!("{ORIGIN}/api/v5/notifications/threads/{id}"), String::new()));
            req.method = "PATCH".into();
            let response = send_authenticated(&mut req, "标记已读失败，请重试。")?;
            if !(200..300).contains(&response.status) {
                return Err(format!("标记已读失败（HTTP {}）。", response.status).into());
            }
            self.links.remove(id);
            return Ok(json!({"read": id}));
        }
        let boundary = field(message, "since");
        let history = message["history"] == true;
        let related = message["related"] == true;
        let number = super::requested_page(message);
        // 铃铛与新消息提醒只跟踪最近 30 天的全部未读，浏览历史不改变基线。
        let (recent, badge) = threads(boundary, false, false, 1)?;
        let (mut page, new) = self.update(&recent, badge)?;
        if new && message["quiet"] == false {
            host::notify(NotificationLevel::Info, "Gitee · 新通知", "点击 Gitee 工具窗口中的铃铛查看未读消息。");
        }
        if history || related || number != 1 {
            let (data, count) = threads(boundary, history, related, number)?;
            page = self.render(&data, count)?;
        }
        page["badge"] = json!(badge);
        Ok(page)
    }

    fn update(&mut self, data: &Value, count: u64) -> Result<(Value, bool), Error> {
        let list = data["list"].as_array().ok_or("无法解析通知列表。")?;
        let mut latest = self.latest.clone().unwrap_or_default();
        let mut new = false;
        for row in list.iter().filter(|row| row["unread"] == true) {
            let Some(id) = row["id"].as_u64() else { continue };
            let key = (field(row, "updated_at").to_owned(), id);
            if self.latest.as_ref().is_some_and(|last| &key > last) && row["mute"] != true {
                new = true;
            }
            latest = latest.max(key);
        }
        self.latest = Some(latest);
        Ok((self.render(data, count)?, new))
    }

    fn render(&mut self, data: &Value, count: u64) -> Result<Value, Error> {
        let list = data["list"].as_array().ok_or("无法解析通知列表。")?;
        let mut items = Vec::new();
        self.links.clear();
        for row in list.iter().filter(|row| row["unread"] == true) {
            let Some(id) = row["id"].as_u64() else { continue };
            let updated = field(row, "updated_at");
            let id = id.to_string();
            self.links.insert(id.clone(), web_link(row));
            items.push(json!({
                "id":id, "title":field(&row["subject"], "title"),
                "content":field(row, "content"), "kind":field(row, "type"),
                "actor":field(&row["actor"], "login"),
                "repo":field(&row["repository"], "full_name"), "created":field(row, "created_at"),
                "updated":updated
            }));
        }
        Ok(json!({"items":items,"count":count}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn historical_and_related_threads_never_raise_recent_badge() {
        let mock = openidea_plugin::mock::MockHost::install()
            .with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test");
        mock.on_fetch(|req| {
            assert!(req.url.contains("threads?unread=true"));
            let data = if req.url.contains("&before=") {
                assert!(req.url.contains("participating=true"));
                assert!(req.url.contains("page=2&"));
                json!({"list":[{"id":42,"unread":true}],"total_count":5995})
            } else {
                assert!(req.url.contains("&since="));
                json!({"list":[],"total_count":0})
            };
            Ok(openidea_plugin::HttpResponse { status:200, body:data.to_string().into_bytes(), ..Default::default() })
        });
        let mut inbox = Inbox::default();
        let mut message = json!({"quiet":false,"since":"2026-01-01T00:00:00Z"});
        let page = inbox.handle(&message).unwrap();
        assert_eq!(page, json!({"count":0,"badge":0,"items":[]}));
        assert_eq!(mock.requests().len(), 1);
        message["history"] = json!(true);
        message["related"] = json!(true);
        message["page"] = json!(2);
        let history = inbox.handle(&message).unwrap();
        assert_eq!(history["badge"], 0);
        assert_eq!(history["count"], 5995);
        assert_eq!(history["items"][0]["id"], "42");
        assert!(mock.notifications().is_empty());
    }

    #[test]
    fn only_explicitly_unread_threads_are_actionable() {
        let mut inbox = Inbox::default();
        let data = json!({"total_count":5000,"list":[
            {"id":1,"unread":false}, {"id":2},
            {"id":3,"unread":true,"created_at":"2025-01-01","updated_at":"2026-01-01"}
        ]});
        let (result, _) = inbox.update(&data, 1).unwrap();
        assert_eq!(result["count"], 1);
        assert_eq!(result["items"][0]["created"], "2025-01-01");
        assert_eq!(result["items"].as_array().unwrap().len(), 1);
        assert_eq!(inbox.links.len(), 1);
        assert!(inbox.links.contains_key("3"));
    }

    #[test]
    fn alerts_once_for_new_threads_and_respects_quiet_mode() {
        use std::sync::atomic::{AtomicU64, Ordering};
        let mock = openidea_plugin::mock::MockHost::install()
            .with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test");
        let counter = AtomicU64::new(0);
        mock.on_fetch(move |req| {
            assert_eq!(req.method, "GET");
            assert!(req.url.contains("threads?unread=true&page=1&per_page=20&since="));
            let id = counter.fetch_add(1, Ordering::Relaxed).min(2);
            let body = json!({"list":[{"id":id,"unread":true}]}).to_string().into_bytes();
            Ok(openidea_plugin::HttpResponse { status:200, body, ..Default::default() })
        });
        let mut inbox = Inbox::default();
        for (quiet, count) in [(false, 0), (true, 0), (false, 1), (false, 1)] {
            inbox.handle(&json!({"quiet": quiet,"since":"2026-01-01T00:00:00Z"})).unwrap();
            assert_eq!(mock.notifications().len(), count);
        }
    }

    #[test]
    fn baseline_repeats_updates_and_muting() {
        let mock = openidea_plugin::mock::MockHost::install().with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test");
        mock.on_fetch(|req| {
            assert_eq!(req.method, "PATCH");
            assert_eq!(req.url, "https://gitee.com/api/v5/notifications/threads/2");
            Ok(openidea_plugin::HttpResponse {status:204, ..Default::default()})
        });
        let mut inbox = Inbox::default();
        let mut data = json!({"total_count":30,"list":[{"id":1,"unread":true,"updated_at":"2026-01-01"}]});
        let (result, alert) = inbox.update(&data, 30).unwrap();
        assert!(!alert);
        assert_eq!(result["count"], 30);
        assert!(!inbox.update(&data, 30).unwrap().1);
        data["list"][0]["updated_at"] = json!("2026-01-02");
        assert!(inbox.update(&data, 30).unwrap().1);
        data["list"][0]["id"] = json!(2);
        data["list"][0]["mute"] = json!(true);
        assert!(!inbox.update(&data, 30).unwrap().1);
        assert!(inbox.handle(&json!({"action":"read","id":"../1"})).is_err());
        assert_eq!(inbox.handle(&json!({"action":"read","id":"2"})).unwrap()["read"], "2");
        assert_eq!(mock.requests().len(), 1);
    }
}
