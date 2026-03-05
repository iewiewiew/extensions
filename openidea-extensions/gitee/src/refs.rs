use super::{field, query_value, request, validate_repository, Error, ORIGIN};
use serde_json::{json, Value};

fn get(target: &str, path: &str) -> Result<Value, Error> {
    validate_repository(target)?;
    let (_, response) = request(&format!("{ORIGIN}/api/v5/repos/{target}{path}"))?;
    if response.status != 200 {
        return Err(format!("读取仓库信息失败（HTTP {}）。", response.status).into());
    }
    serde_json::from_slice(&response.body).map_err(|_| "无法解析仓库信息。".into())
}

pub fn default_branch(target: &str) -> Result<String, Error> {
    let repo = get(target, "")?;
    Ok(field(&repo, "default_branch").to_owned())
}

fn summary(row: &Value) -> Value {
    let commit = &row["commit"];
    let sha = commit.as_str().unwrap_or_else(|| field(commit, "sha"));
    let detail = if commit["commit"].is_object() { &commit["commit"] } else { commit };
    let date = [&detail["committer"], &detail["author"], &row["tagger"]]
        .into_iter().find_map(|user| user["date"].as_str());
    let message = detail["message"].as_str().unwrap_or_else(|| field(row, "message"));
    json!({
        "name":field(row,"name"), "sha":sha, "protected":row["protected"] == true,
        "message":message.lines().next().unwrap_or(""), "updated":date
    })
}

pub fn list(target: &str, tags: bool, page: u32, size: usize) -> Result<(Vec<Value>, bool), Error> {
    let kind = if tags { "tags" } else { "branches" };
    let data = get(target, &format!("/{kind}?page={page}&per_page={size}"))?;
    let rows = data.as_array().ok_or("无法解析分支或标签列表。")?;
    Ok((rows.iter().map(summary).collect(), rows.len() == size))
}

// 保持接口页码不变。第一页额外置顶默认分支，后续页略去重复项。
pub fn visible(target: &str, tags: bool, page: u32, default: &str) -> Result<(Vec<Value>, bool), Error> {
    let (mut rows, next) = list(target, tags, page, super::PAGE_SIZE)?;
    if !tags && !default.is_empty() {
        if page > 1 {
            rows.retain(|row| row["name"] != default);
        } else if !rows.iter().any(|row| row["name"] == default) && next {
            if let Ok(branch) = get(target, &format!("/branches/{}", query_value(default))) {
                rows.insert(0, summary(&branch));
            }
        }
    }
    Ok((rows, next))
}

pub fn open_pull(target: &str, head: &str, base: &str) -> Result<Option<Value>, Error> {
    let path = format!("/pulls?state=open&head={}&base={}", query_value(head), query_value(base));
    let pulls = get(target, &path)?;
    let existing = pulls.as_array().ok_or("无法核对已有 PR。")?.iter().find(|pr| {
        pr["head"]["ref"] == head && pr["base"]["ref"] == base
            && pr["head"]["repo"]["full_name"].as_str().is_none_or(|name| name == target)
    });
    Ok(existing.cloned())
}

pub fn choices(target: &str, page: u32) -> Result<Value, Error> {
    let (rows, next) = list(target, false, page, 100)?;
    let default = if page == 1 { default_branch(target)? } else { String::new() };
    Ok(json!({"rows":rows,"defaultBranch":default,"page":page,"next":next}))
}

pub fn commit(target: &str, sha: &str) -> Result<Value, Error> {
    if !matches!(sha.len(), 40 | 64) || !sha.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("无效的提交编号。".into());
    }
    let data = get(target, &format!("/commits/{}", query_value(sha)))?;
    Ok(summary(&data))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn checks_encoded_pull_branches_and_pins_default() {
        let mock = openidea_plugin::mock::MockHost::install().with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test");
        mock.on_fetch(|req| {
            assert_eq!(req.method, "GET");
            let value = if req.url.ends_with("/pulls?state=open&head=feature%2Fa&base=main") {
                json!([{"number":42,"head":{"ref":"feature/a"},"base":{"ref":"main"}}])
            } else if req.url.ends_with("/branches/main") {
                json!({"name":"main"})
            } else if req.url.ends_with("/branches?page=1&per_page=20") {
                json!(vec![json!({"name":"other"}); 20])
            } else {
                panic!("unexpected request {}", req.url)
            };
            Ok(openidea_plugin::HttpResponse {status:200,body:value.to_string().into_bytes(),..Default::default()})
        });
        assert_eq!(open_pull("team/repo","feature/a","main").unwrap().unwrap()["number"], 42);
        let (rows, next) = visible("team/repo",false,1,"main").unwrap();
        assert!(next);
        assert_eq!(rows[0]["name"], "main");
    }

    #[test]
    fn supports_tag_and_branch_payloads() {
        let branch = summary(&json!({"name":"dev","protected":true,"commit":{
            "sha":"abc","commit":{"message":"first\nbody","author":{"date":"2026-01-02"}}}}));
        assert_eq!(branch["message"], "first");
        assert_eq!(branch["updated"], "2026-01-02");
        assert_eq!(branch["protected"], true);
        assert_eq!(summary(&json!({"name":"v1","commit":"def"}))["sha"], "def");
    }
}
