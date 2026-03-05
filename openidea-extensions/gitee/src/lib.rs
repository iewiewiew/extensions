mod mutations;
mod refs;
mod notifications;

use openidea_plugin::views::{View, ViewEvent, Viewport, Views};
use openidea_plugin::{host, register_plugin, Error, HttpRequest, HttpResponse, Invocation, Plugin};
use serde_json::{json, Value};
use std::collections::HashSet;

const VIEW: &str = "gitee";
const PAGE_SIZE: usize = 20;
const REPOSITORY_PAGE_SIZE: usize = 20;
const ORIGIN: &str = "https://gitee.com";
const BEARER_AUTH: &str = "Bearer {{secret:token}}";
const TOKEN_AUTH: &str = "token {{secret:token}}";

/// 校验 owner/repo，避免非法路径进入 API 或网页地址。
fn validate_repository(target: &str) -> Result<(), Error> {
    let segment = |part: &str| {
        !part.is_empty()
            && part != "."
            && part != ".."
            && part.bytes().all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
    };
    if !target.split_once('/').is_some_and(|(owner, repo)| segment(owner) && segment(repo)) {
        return Err("请输入有效的仓库路径 owner/repo".into());
    }
    Ok(())
}

/// 从 HTTP/SSH remote 中提取 Gitee 仓库路径。
fn repository_from_remote(url: &str) -> Option<&str> {
    let path = if let Some(url) = url.strip_prefix("https://").or_else(|| url.strip_prefix("ssh://")) {
        let (authority, path) = url.split_once('/')?;
        let host = authority.rsplit('@').next()?;
        if !matches!(host, "gitee.com" | "gitee.com:22" | "gitee.com:443") {
            return None;
        }
        path
    } else {
        let (authority, path) = url.split_once(':')?;
        let (_, host) = authority.split_once('@')?;
        if host != "gitee.com" {
            return None;
        }
        path
    };
    let repository = path.strip_suffix(".git").unwrap_or(path);
    validate_repository(repository).ok()?;
    Some(repository)
}

/// 优先选择 Gitee origin，其次选择首个可用的 Gitee remote。
fn preferred_repository(remotes: &[(String, String)]) -> Option<&str> {
    remotes
        .iter()
        .find(|(name, _)| name == "origin")
        .and_then(|(_, url)| repository_from_remote(url))
        .or_else(|| remotes.iter().find_map(|(_, url)| repository_from_remote(url)))
}

/// 每次刷新只读取一次远端，确保仓库选择和分支标记使用同一份数据。
fn project_remotes(ctx: &Invocation) -> Vec<(String, String)> {
    ctx.project().and_then(|project| project.vcs_remotes().ok()).unwrap_or_default()
}

fn local_state(ctx: &Invocation, remotes: &[(String, String)], target: &str) -> (bool, Option<String>) {
    if !remotes.iter().any(|(_, url)| repository_from_remote(url) == Some(target)) {
        return (false, None);
    }
    let branch = ctx.project().and_then(|project| project.vcs_status().ok().flatten())
        .and_then(|status| status.branch).filter(|name| !name.is_empty());
    (true, branch)
}

/// 从页面消息读取页码，非法值统一回退到第一页。
fn requested_page(message: &Value) -> u32 {
    message["page"].as_u64().and_then(|page| u32::try_from(page).ok()).unwrap_or(1).max(1)
}

#[derive(Default)]
pub struct Gitee {
    inbox: notifications::Inbox,
    target: String,
    visible_numbers: HashSet<String>,
    issues: bool,
    repositories: HashSet<String>,
}

impl Plugin for Gitee {
    /// 处理工具窗口和网页打开命令。
    fn run_command(&mut self, id: &str, ctx: &Invocation, _: Option<&str>) -> Result<Option<String>, Error> {
        match id {
            "show" | "show-pulls" => host::reveal_view(VIEW)?,
            "open-repository" => {
                let remotes = project_remotes(ctx);
                let target = preferred_repository(&remotes).ok_or("当前项目没有 Gitee remote。")?;
                validate_repository(target)?;
                host::open_url(&format!("{ORIGIN}/{target}"))?;
            }
            _ => return Err("未知 Gitee 命令".into()),
        }
        Ok(None)
    }
}

fn reply(message: &Value, result: Result<Value, Error>) -> Result<(), Error> {
    let (data, error) = match result {
        Ok(data) => (data, None),
        Err(error) => (Value::Null, Some(error.to_string())),
    };
    host::post_view_message(VIEW, &json!({
        "op": message["op"], "requestId": message["requestId"], "data": data, "error": error,
    }).to_string())
}

impl Views for Gitee {
    /// Web 视图由静态页面承载，原生视图仅提供占位信息。
    fn render(&mut self, _: &str, _: Option<Viewport>, _: &Invocation) -> Result<View, Error> {
        Ok(View::message("Gitee PR"))
    }

    /// 分发仓库、列表、详情和写入操作的页面消息。
    fn handle(&mut self, _: &str, event: ViewEvent, ctx: &Invocation) -> Result<(), Error> {
        let ViewEvent::Message(message) = event else { return Ok(()); };
        let message: Value = serde_json::from_str(&message).map_err(|_| "无效的 Gitee 页面消息")?;
        match message["op"].as_str() {
            Some("save-filter") => {
                let filter = field(&message, "filter");
                let key = match (field(&message, "tab"), filter) {
                    ("pulls", "all" | "my-tests" | "review" | "authored") => "filter.pulls",
                    ("issues", "all" | "created" | "assigned" | "participated") => "filter.issues",
                    _ => return Err("无效的筛选选项。".into()),
                };
                if host::storage::set(key, filter).is_err() {
                    host::notify(openidea_plugin::NotificationLevel::Warning, "Gitee", "筛选仅在本次会话生效，请检查插件存储权限。");
                }
            }
            Some("token-status") => {
                host::post_view_message(VIEW, &json!({
                    "op": "token-status", "configured": host::secret_is_set("token"),
                    "filters": {
                        "pulls": host::storage::get("filter.pulls").ok().flatten(),
                        "issues": host::storage::get("filter.issues").ok().flatten(),
                    },
                }).to_string())?;
            }
            Some("open-settings") => {
                // OpenIDEA 的插件设置页 ID 为 plugins.<插件 ID 中的点替换为连字符>。
                let error = match host::execute_command("file.settings", Some("plugins.iewiewiew-gitee")) {
                    Ok(_) => None,
                    Err(Error::Denied(_)) => Some("未授权 ide.commands，请手动打开「设置 → 插件 → Gitee」。"),
                    Err(_) => Some("无法打开设置，请手动前往「设置 → 插件 → Gitee」。"),
                };
                host::post_view_message(VIEW, &json!({
                    "op": "open-settings", "error": error,
                }).to_string())?;
            }
            Some("get-token") => host::open_url("https://gitee.com/profile/personal_access_tokens")?,
            Some("notifications") => reply(&message, self.inbox.handle(&message))?,
            Some("open") => {
                if let Some(number) = message["number"].as_str() {
                    if self.visible_numbers.contains(number) {
                        let resource = if self.issues { "issues" } else { "pulls" };
                        host::open_url(&format!("{ORIGIN}/{}/{resource}/{number}", self.target))?;
                    }
                }
            }
            Some("choices") | Some("commit-title") => {
                let result = if field(&message, "target") != self.target || !host::secret_is_set("token") {
                    Err("请重新选择仓库并检查私人令牌。".into())
                } else if message["op"] == "choices" {
                    refs::choices(&self.target, requested_page(&message))
                } else {
                    refs::commit(&self.target, field(&message, "sha"))
                };
                reply(&message, result)?;
            }
            Some("preview") | Some("files") | Some("detail") | Some("mutate") => {
                let op = message["op"].as_str().unwrap_or_default();
                let operation = message["operation"].as_str().unwrap_or_default();
                let result = (|| {
                    if message["target"].as_str() != Some(self.target.as_str()) {
                        return Err("当前仓库已切换，请重新打开表单。".into());
                    }
                    let number = message["number"].as_str().filter(|number| {
                        self.visible_numbers.contains(*number)
                    });
                    if matches!(op, "preview" | "files") {
                        if self.issues {
                            return Err("请从 PR 列表重新选择。".into());
                        }
                        let number = number.ok_or("请选择当前列表中的 PR。")?;
                        return if op == "files" {
                            pull_files(&self.target, number)
                        } else {
                            mutations::detail(&self.target, false, number)
                        };
                    }
                    if op == "detail" {
                        return mutations::detail(&self.target, self.issues, number.ok_or("请重新选择条目。")?);
                    }
                    if operation == "issue-edit" && !self.issues || operation == "pr-edit" && self.issues {
                        return Err("当前列表已切换，请重新选择要编辑的条目。".into());
                    }
                    mutations::apply(ctx, &self.target, operation, number, &message["data"])?;
                    Ok(Value::Null)
                })();
                reply(&message, result)?;
            }
            Some("current-repository") => {
                let remotes = project_remotes(ctx);
                let default_target = preferred_repository(&remotes).unwrap_or_default();
                let (can_use_git, branch) = local_state(ctx, &remotes, &self.target);
                host::post_view_message(VIEW, &json!({
                    "op": "current-repository", "currentBranch":branch, "canUseGit":can_use_git, "defaultTarget": default_target, "detected": !default_target.is_empty(),
                }).to_string())?;
            }
            Some("repositories") => {
                let page = requested_page(&message);
                let (repositories, next, error) = match fetch_repositories(page) {
                    Ok((repositories, next)) => {
                        if page == 1 {
                            self.repositories.clear();
                        }
                        self.repositories.extend(repositories.iter().filter_map(|repository| {
                            repository["name"].as_str().map(str::to_owned)
                        }));
                        (repositories, next, None)
                    }
                    Err(error) => (Vec::new(), false, Some(error.to_string())),
                };
                host::post_view_message(VIEW, &json!({
                    "op": "repositories", "requestId":message["requestId"], "repositories": repositories, "page": page,
                    "next": next, "error": error,
                }).to_string())?;
            }
            Some("load") => {
                let remotes = project_remotes(ctx);
                let default_target = preferred_repository(&remotes).unwrap_or_default();
                let selected = message["repository"].as_str().unwrap_or_default();
                // WebView 的仓库列表可能比宿主缓存存活更久。只从授权列表恢复，
                // 不将失效的手动选择静默替换为项目默认仓库。
                let mut selection_error = None;
                let target = if selected.is_empty() {
                    default_target.to_owned()
                } else if self.repositories.contains(selected) {
                    selected.to_owned()
                } else {
                    let source_page = message["repositoryPage"].as_u64()
                        .and_then(|page| u32::try_from(page).ok()).unwrap_or(1).max(1);
                    match fetch_repositories(source_page) {
                        Ok((repos, _)) if repos.iter().any(|repo| repo["name"] == selected) => {
                            self.repositories.insert(selected.to_owned());
                            selected.to_owned()
                        }
                        result => {
                            selection_error = Some(result.err().unwrap_or_else(||
                                "仓库列表已更新，请重新选择有权限的仓库。".into()));
                            String::new()
                        }
                    }
                };
                let mut page = requested_page(&message);
                if target != self.target {
                    page = 1;
                }
                let issues = message["tab"] == "issues";
                let refs_tab = message["tab"] == "refs";
                let mut default_branch = String::new();
                let state = message["state"].as_str().unwrap_or(if issues || refs_tab { "all" } else { "open" });
                let filter = message["filter"].as_str().unwrap_or("all");
                let expired_selection = selection_error.is_some();
                let result = (|| {
                    if let Some(err) = selection_error {
                        return Err(err);
                    }
                    if target.is_empty() {
                        return Err("当前项目没有 Gitee remote，请从仓库列表选择。".into());
                    }
                    if !host::secret_is_set("token") {
                        return Err("请在设置 → 插件 → Gitee 中配置私人令牌。".into());
                    }
                    if refs_tab {
                        default_branch = refs::default_branch(&target)?;
                        return refs::visible(&target, filter == "tags", page, &default_branch);
                    }
                    fetch_page(&target, page, issues, filter, state)
                })();
                let (records, next, error) = match result {
                    Ok((records, next)) => (records, next, None),
                    Err(error) => (Vec::new(), false, Some(error.to_string())),
                };
                self.target = target;
                self.issues = issues;
                let rows: Vec<_> = if refs_tab { records } else { records.iter().map(|row| json!({
                    "number": item_number(row, issues),
                    "title": field(row, "title"),
                    "author": field(&row["user"], "login"),
                    "state": field(row, "state"),
                    "updated": field(row, "updated_at"),
                })).collect() };
                self.visible_numbers = rows.iter().filter_map(|row| {
                    row["number"].as_str().map(str::to_owned)
                }).collect();
                let (can_use_git, branch) = if refs_tab {
                    local_state(ctx, &remotes, &self.target)
                } else { (false, None) };
                host::post_view_message(VIEW, &json!({
                    "page": page, "target": self.target, "defaultTarget": default_target, "detected": !default_target.is_empty(),
                    "op":"load", "requestId":message["requestId"],
                    "selection": selected, "expiredSelection":expired_selection,
                    "currentBranch": branch, "canUseGit": can_use_git,
                    "state": state, "filter": filter, "tab": message["tab"], "defaultBranch":default_branch,
                    "rows": rows, "next": next, "error": error,
                }).to_string())?;
            }
            _ => {}
        }
        Ok(())
    }
}

/// 加载 PR 的变更文件，供侧栏展开预览。
fn pull_files(target: &str, number: &str) -> Result<Value, Error> {
    validate_repository(target)?;
    let (_, response) = request(&format!("{ORIGIN}/api/v5/repos/{target}/pulls/{number}/files"))?;
    if response.status != 200 {
        return Err(format!("加载变更文件失败（HTTP {}）。", response.status).into());
    }
    let files: Vec<Value> = serde_json::from_slice(&response.body)
        .map_err(|_| "无法解析变更文件。")?;
    Ok(file_previews(&files))
}

/// 限制单文件及总 Diff 大小，并避免截断多字节字符。
fn file_previews(files: &[Value]) -> Value {
    let mut budget = 256_000;
    Value::Array(files.iter().map(|file| {
        let patch = field(file, "patch");
        let visible: String = patch.chars().take(budget.min(24_000)).collect();
        budget -= visible.chars().count();
        json!({
            "name": file["filename"].as_str().or_else(|| file["new_path"].as_str()),
            "status": field(file, "status"),
            "additions": file["additions"].as_u64(),
            "deletions": file["deletions"].as_u64(),
            "patch": visible,
            "truncated": visible.len() < patch.len(),
        })
    }).collect())
}

#[test]
fn rejects_invalid_resource_states() {
    for (issues, state) in [(true, "merged"), (false, "progressing"), (true, "open&page=2")] {
        assert!(fetch_list("team/repo", 1, issues, "", state).is_err());
    }
}

#[test]
fn limits_file_preview_without_splitting_unicode() {
    let result = file_previews(&[json!({"filename":"a", "patch":"改".repeat(24001)}), json!({})]);
    assert_eq!(result[0]["patch"], "改".repeat(24000));
    assert_eq!(result[0]["truncated"], true);
    assert_eq!(result[1]["patch"], "");
}

/// 将 Gitee 仓库响应转换为前端分组所需的数据。
fn repository_option(row: &Value, personal: bool) -> Option<Value> {
    let name = row["full_name"].as_str()?;
    validate_repository(name).ok()?;
    let namespace = field(&row["namespace"], "path");
    let group = if namespace.is_empty() { name.split_once('/')?.0 } else { namespace };
    Some(json!({
        "name": name, "group": group, "updatedAt": field(row, "updated_at"), "personal": personal,
    }))
}

/// 拉取一页个人或协作/组织仓库。
fn fetch_repository_page(url: &str, personal: bool) -> Result<(Vec<Value>, bool), Error> {
    let (_, response) = request(url)?;
    if response.status != 200 {
        return Err(format!("加载授权仓库失败（HTTP {}）。请检查私人令牌和仓库权限。", response.status).into());
    }
    let rows: Vec<Value> = serde_json::from_slice(&response.body)
        .map_err(|_| "Gitee 返回了无法解析的仓库列表。")?;
    let more = rows.len() == REPOSITORY_PAGE_SIZE;
    let repositories = rows.iter().filter_map(|row| repository_option(row, personal)).collect();
    Ok((repositories, more))
}

/// 分别加载个人与协作/组织仓库，合并去重并保留下一页标记。
fn fetch_repositories(page: u32) -> Result<(Vec<Value>, bool), Error> {
    if !host::secret_is_set("token") {
        return Err("请在设置 → 插件 → Gitee 中配置私人令牌。".into());
    }
    // V5 不允许 type 与 affiliation 混用，因此个人仓库必须单独查询。
    let personal_url = format!(
        "{ORIGIN}/api/v5/user/repos?type=personal&sort=updated&direction=desc&page={page}&per_page={REPOSITORY_PAGE_SIZE}"
    );
    let shared_url = format!(
        "{ORIGIN}/api/v5/user/repos?affiliation=collaborator,organization_member&sort=updated&direction=desc&page={page}&per_page={REPOSITORY_PAGE_SIZE}"
    );
    let (personal, personal_more) = fetch_repository_page(&personal_url, true)?;
    let (shared, shared_more) = fetch_repository_page(&shared_url, false)?;
    let mut seen = HashSet::new();
    let repositories = personal.into_iter().chain(shared).filter(|repository| {
        seen.insert(field(repository, "name").to_owned())
    }).collect();
    Ok((repositories, personal_more || shared_more))
}

/// 统一 PR 的数字编号与 ISSUE 的字符串编号。
fn item_number(row: &Value, issues: bool) -> Option<String> {
    if issues {
        let number = row["number"].as_str()?;
        return (!number.is_empty() && number.bytes().all(|c| c.is_ascii_alphanumeric()))
            .then(|| number.to_owned());
    }
    row["number"].as_u64().map(|number| number.to_string())
}

/// 按标签与筛选条件加载 PR/ISSUE 分页数据。
fn fetch_page(target: &str, page: u32, issues: bool, filter: &str, state: &str) -> Result<(Vec<Value>, bool), Error> {
    let parameter = match (issues, filter) {
        (_, "all") | (true, "participated") => None,
        (false, "my-tests") => Some("tester"),
        (false, "authored") => Some("author"),
        (false, "review") | (true, "assigned") => Some("assignee"),
        (true, "created") => Some("creator"),
        _ => return Err("无效的 Gitee 筛选类型。".into()),
    };
    let participated = issues && filter == "participated";
    let login = if parameter.is_some() || participated { current_login()? } else { String::new() };
    let query = parameter.map(|key| format!("&{key}={}", query_value(&login))).unwrap_or_default();
    let mut rows = fetch_list(target, page, issues, &query, state)?;
    let next = rows.len() == PAGE_SIZE;
    if participated {
        rows.retain(|row| row["collaborators"].as_array().is_some_and(|users| {
            users.iter().any(|user| field(user, "login").eq_ignore_ascii_case(&login))
        }));
    }
    Ok((rows, next))
}

/// 获取当前令牌对应的 Gitee 登录名。
fn current_login() -> Result<String, Error> {
    let (_, response) = request(&format!("{ORIGIN}/api/v5/user"))?;
    if response.status != 200 {
        return Err(format!("无法确认私人令牌对应的 Gitee 账号（HTTP {}）。", response.status).into());
    }
    let account: Value = serde_json::from_slice(&response.body)
        .map_err(|_| "Gitee 返回了无法解析的账号信息。")?;
    let login = field(&account, "login");
    if login.is_empty() {
        return Err("Gitee 账号响应缺少登录名。".into());
    }
    Ok(login.to_owned())
}

/// 对筛选参数执行 URL 百分号编码。
fn query_value(value: &str) -> String {
    value.bytes().map(|byte| {
        if byte.is_ascii_alphanumeric() || b"-._~".contains(&byte) {
            char::from(byte).to_string()
        } else {
            format!("%{byte:02X}")
        }
    }).collect()
}

fn field<'a>(record: &'a Value, key: &str) -> &'a str {
    record[key].as_str().unwrap_or("")
}

/// 为 V5 请求统一附加 Bearer 鉴权与超时。
fn authorized(mut request: HttpRequest) -> HttpRequest {
    request.headers.push(("Authorization".into(), BEARER_AUTH.into()));
    request.timeout_ms = Some(8000);
    request
}

/// 在 Bearer 与 token 两种鉴权方案之间切换。
fn set_authorization(request: &mut HttpRequest, bearer: bool) {
    let scheme = if bearer { BEARER_AUTH } else { TOKEN_AUTH };
    if let Some((_, value)) = request.headers.iter_mut()
        .find(|(name, _)| name.eq_ignore_ascii_case("authorization"))
    {
        *value = scheme.into();
    }
}

/// 发送请求，Bearer 未获接受时使用 token 方案重试一次。
fn send_authenticated(request: &mut HttpRequest, error: &'static str) -> Result<HttpResponse, Error> {
    fetch_authenticated(request).map_err(|_| error.into())
}

fn fetch_authenticated(request: &mut HttpRequest) -> Result<HttpResponse, Error> {
    let mut response = host::fetch(request)?;
    if response.status == 401 {
        set_authorization(request, false);
        response = host::fetch(request)?;
    }
    Ok(response)
}

/// 发起带统一鉴权的 GET 请求，并保留请求供错误诊断使用。
fn request(url: &str) -> Result<(HttpRequest, HttpResponse), Error> {
    let mut request = authorized(HttpRequest::get(url).header("Accept", "application/json"));
    let response = send_authenticated(&mut request, "无法请求 Gitee，请检查网络和插件权限。")?;
    Ok((request, response))
}

/// 拉取 PR/ISSUE 列表，并细分常见的权限与限流错误。
fn fetch_list(target: &str, page: u32, issues: bool, extra_filter: &str, state: &str) -> Result<Vec<Value>, Error> {
    validate_repository(target)?;
    match (issues, state) {
        (_, "all" | "open" | "closed") | (false, "merged") | (true, "progressing" | "rejected") => {}
        _ => return Err("无效的 Gitee 条目状态。".into()),
    }
    let (resource, order) = if issues {
        ("issues", "&sort=updated&direction=desc")
    } else {
        ("pulls", "")
    };
    let url = format!("{ORIGIN}/api/v5/repos/{target}/{resource}?page={page}&per_page={PAGE_SIZE}&state={state}{order}{extra_filter}");
    let (mut request, response) = request(&url)?;
    match response.status {
        200 => serde_json::from_slice(&response.body).map_err(|_| "Gitee 返回了无法解析的列表。".into()),
        401 => {
            request.url = format!("{ORIGIN}/api/v5/user");
            let token_scheme = host::fetch(&request).ok().map(|response| response.status);
            let bearer_scheme = if token_scheme == Some(200) {
                None
            } else {
                set_authorization(&mut request, true);
                host::fetch(&request).ok().map(|response| response.status)
            };
            let message = match (token_scheme, bearer_scheme) {
                (Some(200), _) | (_, Some(200)) => {
                    "Gitee 已接受私人令牌，但仓库接口返回 HTTP 401。请检查仓库访问权限和令牌的接口权限。"
                }
                (Some(401), Some(401)) => {
                    "Gitee 的账号接口和仓库接口均返回 HTTP 401。请检查 OpenIDEA 保存的私人令牌是否与已验证的令牌一致。"
                }
                _ => "仓库接口返回 HTTP 401，账号接口暂未确认令牌状态。",
            };
            Err(message.into())
        }
        403 => Err("访问被拒绝，请检查令牌与仓库权限。".into()),
        404 => Err("资源不存在或当前账号无权访问，请检查仓库路径。".into()),
        429 => Err("Gitee 请求过于频繁，请稍后刷新。".into()),
        status => Err(format!("Gitee 返回 HTTP {status}。").into()),
    }
}

register_plugin!(Gitee, views);

#[cfg(test)]
mod tests {
    use super::*;
    use openidea_plugin::{mock::MockHost, HttpResponse};

    #[test]
    fn resolves_gitee_remotes_and_prefers_origin() {
        for url in [
            "git@gitee.com:team/repo.git",
            "ssh://git@gitee.com/team/repo.git",
            "ssh://user@gitee.com:22/team/repo.git",
            "https://user@gitee.com/team/repo.git",
            "https://gitee.com/team/repo",
        ] {
            assert_eq!(repository_from_remote(url), Some("team/repo"));
        }
        for url in [
            "https://github.com/team/repo",
            "https://gitee.com.example/team/repo",
            "https://gitee.com/team/../repo",
            "https://gitee.com/team/repo?query",
        ] {
            assert_eq!(repository_from_remote(url), None);
        }

        let mut remotes = [
            ("mirror".into(), "git@gitee.com:team/mirror.git".into()),
            ("origin".into(), "git@gitee.com:team/main.git".into()),
        ];
        assert_eq!(preferred_repository(&remotes), Some("team/main"));
        remotes[1].1 = "git@github.com:team/main.git".into();
        assert_eq!(preferred_repository(&remotes), Some("team/mirror"));
    }

    #[test]
    fn setup_opens_only_the_gitee_settings_page() {
        let mock = MockHost::install().with_capabilities(&["ide.commands"]);
        mock.on_command("file.settings", |page| {
            assert_eq!(page, Some("plugins.iewiewiew-gitee"));
            Ok(None)
        });
        let message = json!({"op":"open-settings","page":"other","command":"other"});
        Gitee::default().handle(VIEW, ViewEvent::Message(message.to_string()), &mock.invocation()).unwrap();
        let response: Value = serde_json::from_str(&mock.view_messages()[0].1).unwrap();
        assert_eq!(response, json!({"op":"open-settings","error":null}));
    }

    #[test]
    fn setup_shows_manual_path_without_command_permission() {
        let mock = MockHost::install().with_capabilities(&["secrets"]);
        let message = json!({"op":"open-settings"});
        Gitee::default().handle(VIEW, ViewEvent::Message(message.to_string()), &mock.invocation()).unwrap();
        let response: Value = serde_json::from_str(&mock.view_messages()[0].1).unwrap();
        assert!(field(&response, "error").contains("设置 → 插件 → Gitee"));
    }

    #[test]
    fn persists_role_filters_independently_across_instances() {
        let mock = MockHost::install().with_capabilities(&["storage", "secrets"]);
        for (tab, filter) in [("pulls","review"), ("issues","assigned")] {
            let message = json!({"op":"save-filter","tab":tab,"filter":filter});
            Gitee::default().handle(VIEW, ViewEvent::Message(message.to_string()), &mock.invocation()).unwrap();
        }
        let request = ViewEvent::Message(json!({"op":"token-status"}).to_string());
        Gitee::default().handle(VIEW, request, &mock.invocation()).unwrap();
        let response: Value = serde_json::from_str(&mock.view_messages()[0].1).unwrap();
        assert_eq!(response["filters"], json!({"pulls":"review","issues":"assigned"}));
    }

    #[test]
    fn setup_exposes_only_token_presence_and_opens_the_fixed_gitee_page() {
        let mock = MockHost::install().with_capabilities(&["secrets"]);
        let mut plugin = Gitee::default();
        for configured in [false, true] {
            if configured {
                mock.set_secret("token", "test-secret");
            }
            plugin.handle(VIEW, ViewEvent::Message(json!({"op":"token-status"}).to_string()),
                &mock.invocation()).unwrap();
            let messages = mock.view_messages();
            let result: Value = serde_json::from_str(&messages.last().unwrap().1).unwrap();
            assert_eq!(result, json!({"op":"token-status","configured":configured,"filters":{"pulls":null,"issues":null}}));
        }
        plugin.handle(VIEW, ViewEvent::Message(json!({"op":"get-token"}).to_string()),
            &mock.invocation()).unwrap();
        assert_eq!(mock.opened_urls(), ["https://gitee.com/profile/personal_access_tokens"]);
        assert!(mock.requests().is_empty());
    }

    #[test]
    fn local_branch_requires_matching_remote_and_attached_head() {
        let mock = MockHost::install().with_capabilities(&["vcs.read"]);
        mock.set_vcs_remotes(&[("origin", "git@gitee.com:team/repo.git")]);
        mock.set_vcs_status(Some(openidea_plugin::RepositoryStatus {
            branch: Some("feature/a".into()), ..Default::default()
        }));
        let remotes = project_remotes(&mock.invocation());
        assert_eq!(local_state(&mock.invocation(), &remotes, "team/repo"), (true, Some("feature/a".into())));
        assert_eq!(local_state(&mock.invocation(), &remotes, "other/repo"), (false, None));
        mock.set_vcs_status(Some(Default::default()));
        assert_eq!(local_state(&mock.invocation(), &remotes, "team/repo"), (true, None));
    }

    #[test]
    fn resolves_the_current_repository_without_loading_another_repository_list() {
        let mock = MockHost::install().with_capabilities(&["vcs.read"]);
        mock.set_vcs_remotes(&[
            ("mirror", "git@gitee.com:team/mirror.git"),
            ("origin", "git@gitee.com:team/current.git"),
        ]);
        let mut plugin = Gitee::default();

        plugin.handle(
            VIEW,
            ViewEvent::Message(json!({"op":"current-repository"}).to_string()),
            &mock.invocation(),
        ).unwrap();

        let messages = mock.view_messages();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].0, VIEW);
        let response: Value = serde_json::from_str(&messages[0].1).unwrap();
        assert_eq!(response["op"], "current-repository");
        assert_eq!(response["defaultTarget"], "team/current");
        assert_eq!(response["detected"], true);
        assert!(mock.requests().is_empty());
    }

    #[test]
    fn ignores_stored_repository_when_project_has_no_git_remotes() {
        let mock = MockHost::install().with_capabilities(&["vcs.read", "storage"]);
        host::storage::set("repository", "hightest/java-maven-example").unwrap();
        mock.set_vcs_remotes(&[]);

        assert_eq!(preferred_repository(&project_remotes(&mock.invocation())), None);
    }

    #[test]
    fn restores_manual_selection_from_authorized_page_without_remote() {
        let mock = MockHost::install().with_capabilities(&["vcs.read", "net:gitee.com", "secrets"]);
        mock.set_secret("token", "test");
        mock.set_vcs_remotes(&[]);
        mock.on_fetch(|request| {
            let body = if request.url.contains("/user/repos?") {
                assert!(request.url.contains("page=2&"));
                json!([{"full_name":"team/demo"}])
            } else {
                assert!(request.url.contains("/repos/team/demo/pulls?"));
                json!([])
            };
            Ok(HttpResponse {status:200,body:body.to_string().into_bytes(),..Default::default()})
        });
        let mut plugin = Gitee::default();
        for (id, repo) in [(1,"team/demo"), (2,"team/missing")] {
            let msg = json!({"op":"load","tab":"pulls","repository":repo,"repositoryPage":2,"requestId":id});
            plugin.handle(VIEW, ViewEvent::Message(msg.to_string()), &mock.invocation()).unwrap();
            let response: Value = serde_json::from_str(&mock.view_messages().last().unwrap().1).unwrap();
            assert_eq!(response["requestId"], id);
            assert_eq!(response["expiredSelection"], id==2);
            assert_eq!(response["target"], if id==1 { "team/demo" } else { "" });
            assert_eq!(response["error"].is_null(), id==1);
        }
    }

    #[test]
    fn lists_personal_and_shared_repositories_separately_and_deduplicates_them() {
        let mock = MockHost::install().with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test-personal");
        mock.on_fetch(|request| {
            let personal_url = "https://gitee.com/api/v5/user/repos?type=personal&sort=updated&direction=desc&page=2&per_page=20";
            let shared_url = "https://gitee.com/api/v5/user/repos?affiliation=collaborator,organization_member&sort=updated&direction=desc&page=2&per_page=20";
            let mut rows = match request.url.as_str() {
                url if url == personal_url => vec![json!({
                    "full_name":"me/personal", "namespace":{"path":"me"}, "updated_at":"2026-12-25T20:00:00+08:00"
                })],
                url if url == shared_url => vec![
                    json!({"full_name":"team/repo", "namespace":{"path":"team"}, "updated_at":"2026-12-25T21:00:00+08:00"}),
                    json!({"full_name":"me/personal", "namespace":{"path":"me"}}),
                ],
                _ => panic!("unexpected request {}", request.url),
            };
            rows.resize(REPOSITORY_PAGE_SIZE, json!({"full_name":"team/../invalid"}));
            Ok(HttpResponse {
                status: 200,
                body: serde_json::to_vec(&rows).unwrap(),
                ..HttpResponse::default()
            })
        });
        let (repositories, next) = fetch_repositories(2).unwrap();
        assert!(next);
        assert_eq!(repositories.len(), 2);
        assert_eq!(repositories[0]["name"], "me/personal");
        assert_eq!(repositories[0]["group"], "me");
        assert_eq!(repositories[0]["personal"], true);
        assert_eq!(repositories[0]["updatedAt"], "2026-12-25T20:00:00+08:00");
        assert_eq!(repositories[1]["name"], "team/repo");
        assert_eq!(repositories[1]["personal"], false);
        assert_eq!(mock.requests().len(), 2);
    }

    #[test]
    fn sends_state_with_paging_and_issue_order() {
        let mock = MockHost::install().with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test-personal");
        mock.on_fetch(|request| {
            assert!(request.url.ends_with("/pulls?page=3&per_page=20&state=merged")
                || request.url.ends_with("/issues?page=3&per_page=20&state=progressing&sort=updated&direction=desc"));
            Ok(HttpResponse { status: 200, body: b"[]".to_vec(), ..HttpResponse::default() })
        });
        fetch_page("team/repo", 3, false, "all", "merged").unwrap();
        fetch_page("team/repo", 3, true, "all", "progressing").unwrap();
        assert_eq!(mock.requests().len(), 2);
    }

    #[test]
    fn my_tests_uses_the_authenticated_login_as_a_server_side_filter() {
        let mock = MockHost::install().with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test-personal");
        mock.on_fetch(|request| {
            let body = match request.url.as_str() {
                "https://gitee.com/api/v5/user" => br#"{"login":"a+b"}"#.to_vec(),
                "https://gitee.com/api/v5/repos/team/repo/pulls?page=2&per_page=20&state=all&tester=a%2Bb"
                | "https://gitee.com/api/v5/repos/team/repo/pulls?page=2&per_page=20&state=all&author=a%2Bb"
                | "https://gitee.com/api/v5/repos/team/repo/pulls?page=2&per_page=20&state=all&assignee=a%2Bb" => {
                    br#"[{"number":42}]"#.to_vec()
                }
                _ => panic!("unexpected request {}", request.url),
            };
            Ok(HttpResponse { status: 200, body, ..HttpResponse::default() })
        });
        for filter in ["my-tests", "authored", "review"] {
            assert_eq!(fetch_page("team/repo", 2, false, filter, "all").unwrap().0[0]["number"], 42);
        }
        assert_eq!(mock.requests().len(), 6);
    }

    #[test]
    fn issue_filters_use_update_order_and_keep_paging_for_collaborator_matches() {
        let mock = MockHost::install().with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test-personal");
        mock.on_fetch(|request| {
            if request.url.ends_with("/api/v5/user") {
                return Ok(HttpResponse {
                    status: 200,
                    body: br#"{"login":"me"}"#.to_vec(),
                    ..HttpResponse::default()
                });
            }
            let prefix = "https://gitee.com/api/v5/repos/team/repo/issues?page=2&per_page=20&state=all&sort=updated&direction=desc";
            let suffix = request.url.strip_prefix(prefix).expect("updated order is sent to Gitee");
            let rows = match suffix {
                "&creator=me" | "&assignee=me" => vec![json!({"number":"I123"})],
                "" => {
                    let mut page = vec![json!({"number":"I123","collaborators":[{"login":"ME"}]})];
                    page.resize(PAGE_SIZE, json!({"number":"I999","collaborators":[{"login":"other"}]}));
                    page
                }
                _ => panic!("unexpected filter {suffix}"),
            };
            Ok(HttpResponse {
                status: 200,
                body: serde_json::to_vec(&rows).unwrap(),
                ..HttpResponse::default()
            })
        });
        assert_eq!(fetch_page("team/repo", 2, true, "created", "all").unwrap().0.len(), 1);
        assert_eq!(fetch_page("team/repo", 2, true, "assigned", "all").unwrap().0.len(), 1);
        assert_eq!(fetch_page("team/repo", 2, true, "all", "all").unwrap().0.len(), PAGE_SIZE);
        let (rows, next) = fetch_page("team/repo", 2, true, "participated", "all").unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(item_number(&rows[0], true).as_deref(), Some("I123"));
        assert!(next);
    }

    #[test]
    fn v5_retries_unauthorized_requests_with_the_token_scheme() {
        let mock = MockHost::install()
            .with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test-personal");
        mock.on_fetch(|request| {
            let auth = request.headers.iter()
                .filter(|(key, _)| key.eq_ignore_ascii_case("authorization"))
                .map(|(_, value)| value.as_str())
                .collect::<Vec<_>>();
            Ok(HttpResponse {
                status: if auth == ["token test-personal"] { 200 } else { 401 },
                body: b"[]".to_vec(),
                ..HttpResponse::default()
            })
        });
        assert!(fetch_list("team/repo", 1, false, "", "all").is_ok());
        assert_eq!(mock.requests().len(), 2);
    }

    #[test]
    fn v5_reports_repository_access_separately_when_the_account_accepts_the_token() {
        let mock = MockHost::install().with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test-personal");
        mock.on_fetch(|request| Ok(HttpResponse {
            status: if request.url.ends_with("/api/v5/user") { 200 } else { 401 },
            ..HttpResponse::default()
        }));

        let error = fetch_list("team/repo", 1, false, "", "all").unwrap_err();
        assert!(error.to_string().contains("已接受私人令牌"));
        assert_eq!(mock.requests().len(), 3);
    }

}
