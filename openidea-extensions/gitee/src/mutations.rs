use super::{
    authorized, field, item_number, repository_from_remote, request, fetch_authenticated,
    validate_repository, ORIGIN,
};
use openidea_plugin::{host, Error, HttpRequest, Invocation};
use serde_json::{json, Value};

/// 读取 PR/ISSUE 详情，并统一为编辑表单和预览所需字段。
pub fn detail(target: &str, issues: bool, number: &str) -> Result<Value, Error> {
    validate_repository(target)?;
    let url = if issues {
        format!("{ORIGIN}/api/v5/repos/{target}/issues/{number}")
    } else {
        format!("{ORIGIN}/api/v5/repos/{target}/pulls/{number}")
    };
    let (_, response) = request(&url)?;
    if response.status != 200 {
        return Err(format!("加载详情失败（HTTP {}）。", response.status).into());
    }
    let record: Value = serde_json::from_slice(&response.body).map_err(|_| "无法解析 Gitee 详情。")?;
    if item_number(&record, issues).as_deref() != Some(number) {
        return Err("Gitee 返回的详情编号与所选条目不一致。".into());
    }
    Ok(json!({
        "title": field(&record, "title"), "body": field(&record, "body"),
        "head": field(&record["head"], "ref"), "base": field(&record["base"], "ref"),
        "sha": field(&record["head"], "sha"), "changed": record["changed_files"].as_u64(),
    }))
}

/// 读取并校验必填文本。
fn required<'a>(data: &'a Value, key: &str, label: &str) -> Result<&'a str, Error> {
    let value = field(data, key).trim();
    if value.is_empty() {
        return Err(format!("请填写{label}。").into());
    }
    Ok(value)
}

/// 按操作类型构造 Gitee V5 写入请求。
fn api_change(target: &str, operation: &str, number: Option<&str>, data: &Value) -> Result<HttpRequest, Error> {
    validate_repository(target)?;
    let (owner, repo) = target.split_once('/').ok_or("仓库未选定。")?;
    let root = format!("{ORIGIN}/api/v5/repos/{target}");
    if operation == "pr-create" && required(data, "head", "源分支")? == required(data, "base", "目标分支")? {
        return Err("源分支和目标分支不能相同。".into());
    }
    if operation == "branch-create" {
        let name = required(data, "name", "分支名")?;
        if name.starts_with('-') || name.ends_with('.') || name.contains("..") || name.contains("@{")
            || name.split('/').any(|part| part.is_empty() || part.starts_with('.') || part.ends_with(".lock"))
            || name.chars().any(|c| c.is_control() || " ~^:?*[\\".contains(c))
        {
            return Err("请输入有效的 Git 分支名。".into());
        }
    }
    let description = field(data, "body");
    let (method, url, body) = match operation {
        "branch-create" => (
            "POST", format!("{root}/branches"),
            json!({"branch_name": required(data, "name", "分支名")?, "refs": required(data, "source", "来源引用")?}),
        ),
        "pr-create" => (
            "POST", format!("{root}/pulls"),
            json!({"title": required(data, "title", "标题")?, "body": description,
                   "head": required(data, "head", "源分支")?, "base": required(data, "base", "目标分支")?}),
        ),
        "issue-create" => (
            "POST", format!("{ORIGIN}/api/v5/repos/{owner}/issues"),
            json!({"repo": repo, "title": required(data, "title", "标题")?, "body": description}),
        ),
        "pr-edit" | "issue-edit" => {
            let number = number.ok_or("请从当前列表选择要编辑的条目。")?;
            let title = required(data, "title", "标题")?;
            if operation == "pr-edit" {
                ("PATCH", format!("{root}/pulls/{number}"), json!({"title": title, "body": description}))
            } else {
                ("PATCH", format!("{ORIGIN}/api/v5/repos/{owner}/issues/{number}"),
                    json!({"repo": repo, "title": title, "body": description}))
            }
        }
        _ => return Err("未知的仓库操作。".into()),
    };
    let mut request = authorized(HttpRequest::post(&url, body.to_string())
        .header("Accept", "application/json")
        .header("Content-Type", "application/json"));
    request.method = method.into();
    Ok(request)
}

/// 提交 API 写入请求，并将 HTTP 状态转换为操作提示。
fn apply_api(mut request: HttpRequest, pull: Option<(&str, &str, &str)>) -> Result<(), Error> {
    if let Some((target, head, base)) = pull {
        if let Some(pr) = super::refs::open_pull(target, head, base)? {
            return Err(format!("相同分支已有开放的 PR #{}，请勿重复创建。", pr["number"]).into());
        }
        request.timeout_ms = Some(20_000);
    }
    let result = fetch_authenticated(&mut request).map_err(|error| {
        // 不展示原始网络错误，避免泄露请求中的敏感信息。
        let message = error.to_string().to_ascii_lowercase();
        let reason = match error {
            Error::Denied(_) => "OpenIDEA 拒绝了请求，请检查插件权限",
            Error::Cancelled => "请求已取消",
            Error::Invalid(_) => "OpenIDEA 无法处理请求参数",
            _ if message.contains("timed out") || message.contains("timeout") => "等待 Gitee 响应超时",
            _ if message.contains("certificate") => "证书校验失败",
            _ if message.contains("dns") => "域名解析失败",
            _ if message.contains("connect") => "连接 Gitee 失败",
            _ => "未能收到完整的 Gitee 响应",
        };
        if let Some((target, head, base)) = pull {
            if !matches!(error, Error::Cancelled | Error::Denied(_) | Error::Invalid(_)) {
                match super::refs::open_pull(target, head, base) {
                    Ok(Some(pr)) => return format!("{reason}。已查到相同分支的开放 PR #{}，请勿重复提交。", pr["number"]),
                    Ok(None) => return format!("{reason}。暂未查到相同分支的开放 PR，请稍后在 Gitee 核对后再试。"),
                    Err(_) => {}
                }
            }
        }
        format!("{reason}。请在 Gitee 核对提交结果后再试。")
    })?;
    if (200..300).contains(&result.status) {
        return Ok(());
    }
    let hint = match result.status {
        401 | 403 => "请检查私人令牌的写权限以及仓库权限。",
        409 | 422 => "请检查分支、引用、标题和仓库规则。",
        404 => "请检查仓库或条目是否存在，以及当前账号是否有访问权限。",
        _ => "请在 Gitee 中核对操作结果。",
    };
    Err(format!("Gitee 返回 HTTP {}。{hint}", result.status).into())
}

/// 生成 Git 引用，并提前拒绝危险的 refspec 字符。
fn git_ref(namespace: &str, name: &str) -> Result<String, Error> {
    if name.starts_with('-') || name.contains('*') || name.contains(':') {
        return Err("请输入单个有效的 Git 引用名。".into());
    }
    Ok(format!("refs/{namespace}/{name}"))
}

/// 仅展示已知错误类别，Git 原始输出可能包含凭据和仓库 URL。
fn pull_error(remote: &str, name: &str, result: &openidea_plugin::ProcessOutput) -> Error {
    let log = format!("{}\n{}", result.stderr, result.stdout).to_lowercase();
    let has = |keys: &[&str]| keys.iter().any(|k| log.contains(k));
    let reason = if has(&["couldn't find remote ref", "无法找到远程引用", "找不到远程引用"]) {
        "远端没有同名分支，请检查分支名称。"
    } else if has(&["host key verification failed", "remote host identification has changed"]) {
        "SSH 主机密钥校验失败，请核对远端主机身份。"
    } else if has(&["permission denied (publickey", "sign_and_send_pubkey", "agent refused operation"]) {
        "SSH 认证失败，请检查 OpenIDEA 能否使用已授权的 SSH 密钥。"
    } else if has(&["authentication failed", "could not read username", "could not read password", "error: 403", "鉴权失败"]) {
        "Git 认证或访问权限检查失败，请检查本机 Git 凭据和仓库权限。"
    } else if has(&["not possible to fast-forward", "diverging branches", "无法快进"]) {
        "本地和远端已分叉，无法快进。请先检查提交历史，再决定合并或变基。"
    } else if has(&["would be overwritten", "would be removed", "将被合并操作覆盖", "将被覆盖"]) {
        "更新会覆盖本地文件，请先备份或搁置相关改动（包括未跟踪文件）。"
    } else if has(&["cannot lock ref", "index.lock", "unable to create", "无法锁定引用"]) {
        "Git 无法锁定引用或写入文件，请检查并发 Git 操作及目录权限。"
    } else if has(&["could not resolve", "timed out", "failed to connect", "connection refused", "connection reset", "连接超时"]) {
        "连接远端失败，请检查网络、代理和远端地址。"
    } else if has(&["unknown option", "unknown switch", "未知选项"]) {
        "当前 Git 不支持拉取参数，请检查 OpenIDEA 使用的 Git 版本。"
    } else if result.status.is_none() {
        "Git 进程被中断，请先核对本地分支状态。"
    } else {
        "请在 OpenIDEA 终端查看 Git 输出，核对远端访问和当前分支状态。"
    };
    let code = result.status.map(|n| format!("，退出码 {n}")).unwrap_or_default();
    format!("拉取 {remote}/{name} 失败{code}。{reason}").into()
}

/// 使用本机 Git 与凭据完成远端分支或标签写入。
fn apply_git(ctx: &Invocation, target: &str, operation: &str, data: &Value) -> Result<(), Error> {
    let project = ctx.project().ok_or("当前窗口没有 Git 项目。")?;
    let remotes = project.vcs_remotes()?;
    let (remote, _) = remotes.iter()
        .filter(|(_, url)| repository_from_remote(url) == Some(target))
        .min_by_key(|(name, _)| name != "origin")
        .ok_or("请切换到当前项目的 Gitee 仓库后再操作远端分支或标签。")?;

    let git = |args: &[&str]| {
        let args: Vec<_> = args.iter().map(|arg| (*arg).to_owned()).collect();
        project.run_process("git", &args, None).map_err(|error| match error {
            Error::Denied(_) => "请在 Gitee 插件权限中允许 process:git。",
            _ => "无法运行 Git，请检查本机 Git 和仓库认证。",
        })
    };
    let pull = operation == "pull";
    let sync = pull || operation == "push";
    let urls_result = if pull {
        git(&["remote", "get-url", "--all", "--", remote])?
    } else {
        git(&["remote", "get-url", "--push", "--all", "--", remote])?
    };
    let mut urls = urls_result.stdout.lines();
    if urls_result.status != Some(0)
        || urls.next().and_then(repository_from_remote) != Some(target)
        || urls.next().is_some()
    {
        return Err("Git 远端地址与所选仓库不一致，或配置了多个地址。".into());
    }

    let name = required(data, "name", "名称")?;
    let namespace = if sync || operation == "branch-delete" { "heads" } else { "tags" };
    let reference = git_ref(namespace, name)?;
    if git(&["check-ref-format", &reference])?.status != Some(0) {
        return Err("请输入有效的分支或标签名。".into());
    }

    if sync {
        let status = project.vcs_status()?.ok_or("无法读取本地仓库状态。")?;
        if status.operation.is_some() {
            return Err("请先完成当前 Git 操作。".into());
        }
        let head = git(&["symbolic-ref", "--quiet", "HEAD"])?;
        if head.status != Some(0) || head.stdout.trim() != reference || status.branch.as_deref() != Some(name) {
            return Err("当前分支已变化，请刷新后重新确认。".into());
        }
        if pull {
            let result = git(&["pull", "--ff-only", "--no-rebase", "--no-autostash",
                "--no-recurse-submodules", "--no-tags", "--", remote, &reference])?;
            if result.status != Some(0) {
                return Err(pull_error(remote, name, &result));
            }
        } else {
            let refspec = format!("{reference}:{reference}");
            let result = git(&["push", "--porcelain", "--no-follow-tags", "--recurse-submodules=no",
                "--", remote, &refspec])?;
            if result.status != Some(0) {
                return Err("推送失败。请检查认证、分支保护和远端更新，必要时先拉取。".into());
            }
        }
        return Ok(());
    }

    let lease;
    let mut args = vec!["push", "--porcelain", "--no-follow-tags", "--recurse-submodules=no"];
    let refspec = if operation == "tag-create" {
        let source = required(data, "source", "本地来源引用")?;
        let revision = format!("{source}^{{commit}}");
        let resolved = git(&["rev-parse", "--verify", "--end-of-options", &revision])?;
        let commit = resolved.stdout.trim();
        if resolved.status != Some(0) || !matches!(commit.len(), 40 | 64)
            || !commit.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err("无法解析本地来源引用，请填写本地分支、提交 SHA 或 HEAD。".into());
        }
        // 空期望值确保仅在远端标签不存在时创建，避免覆盖已有标签。
        lease = format!("--force-with-lease={reference}:");
        args.push(&lease);
        format!("{commit}:{reference}")
    } else {
        if field(data, "confirmation") != name {
            return Err("请重新输入完整名称确认删除。".into());
        }
        format!(":{reference}")
    };
    args.extend(["--", remote, &refspec]);
    let result = git(&args)?;
    if result.status == Some(0) {
        Ok(())
    } else {
        Err("Git 推送未完成。请检查远端写权限、分支或标签保护规则，并核对远端状态。".into())
    }
}

/// 按操作类型分流到 Gitee API 或本机 Git 写入。
pub fn apply(ctx: &Invocation, target: &str, operation: &str, number: Option<&str>, data: &Value) -> Result<(), Error> {
    validate_repository(target)?;
    match operation {
        "pull" | "push" | "branch-delete" | "tag-create" | "tag-delete" => apply_git(ctx, target, operation, data),
        _ => {
            if !host::secret_is_set("token") {
                return Err("请先配置具备写权限的 Gitee 私人令牌。".into());
            }
            let request = api_change(target, operation, number, data)?;
            let pull = (operation == "pr-create").then(|| (target, field(data,"head").trim(), field(data,"base").trim()));
            apply_api(request, pull)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timed_out_creation_checks_open_pr_without_reposting() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let mock = openidea_plugin::mock::MockHost::install().with_capabilities(&["net:gitee.com", "secrets"]);
        mock.set_secret("token", "test");
        let calls = AtomicUsize::new(0);
        mock.on_fetch(move |req| {
            let body = match (calls.fetch_add(1, Ordering::SeqCst), req.method.as_str()) {
                (0, "GET") => json!([]),
                (1, "POST") => {
                    assert_eq!(req.timeout_ms, Some(20_000));
                    return Err(Error::Failed("timed out: sensitive".into()));
                }
                (2, "GET") => json!([{"number":42,"head":{"ref":"dev"},"base":{"ref":"main"}}]),
                _ => panic!("unexpected request"),
            };
            Ok(openidea_plugin::HttpResponse {status:200,body:body.to_string().into_bytes(),..Default::default()})
        });
        let req = api_change("team/repo", "pr-create", None, &json!({"head":"dev","base":"main","title":"x"})).unwrap();
        let error = apply_api(req, Some(("team/repo","dev","main"))).unwrap_err().to_string();
        assert!(error.contains("超时") && error.contains("#42") && !error.contains("sensitive"));
    }

    #[test]
    fn pull_diagnostics_distinguish_failures_and_hide_credentials() {
        for (detail, expected) in [
            ("Permission denied (publickey).", "SSH 认证"),
            ("couldn't find remote ref refs/heads/dev", "同名分支"),
            ("Not possible to fast-forward, aborting.", "已分叉"),
            ("无法快进，终止。", "已分叉"),
            ("untracked working tree files would be overwritten", "覆盖本地文件"),
            ("Could not resolve host", "连接远端"),
            ("other", "退出码 128"),
        ] {
            let result = openidea_plugin::ProcessOutput {
                status: Some(128), stdout: String::new(),
                stderr: format!("fatal: {detail} https://user:SECRET@example.invalid"),
            };
            let msg = pull_error("origin", "dev", &result).to_string();
            assert!(msg.contains(expected) && msg.contains("origin/dev") && !msg.contains("SECRET"));
        }
    }

    #[test]
    fn sync_rechecks_head_and_uses_explicit_same_name_refs() {
        use openidea_plugin::{mock::MockHost, RepositoryStatus, ProcessOutput};
        let mock = MockHost::install().with_capabilities(&["vcs.read", "process:git"]);
        mock.set_vcs_remotes(&[("origin", "git@gitee.com:team/repo.git")]);
        mock.set_vcs_status(Some(RepositoryStatus { branch:Some("feature/a".into()), ..Default::default() }));
        mock.on_process("git", |args, _| {
            let stdout = match args[0].as_str() {
                "remote" => "https://gitee.com/team/repo.git",
                "symbolic-ref" => "refs/heads/feature/a",
                "check-ref-format" => "",
                "pull" => {
                    assert!(args.contains(&"--ff-only".into()));
                    assert_eq!(args.last().unwrap(), "refs/heads/feature/a");
                    ""
                }
                "push" => {
                    assert!(!args.iter().any(|arg| arg.starts_with("--force")));
                    assert_eq!(args.last().unwrap(), "refs/heads/feature/a:refs/heads/feature/a");
                    ""
                }
                _ => panic!("unexpected Git command"),
            };
            Ok(ProcessOutput { status:Some(0), stdout:stdout.into(), stderr:String::new() })
        });
        for operation in ["pull", "push"] {
            apply_git(&mock.invocation(),"team/repo",operation,&json!({"name":"feature/a"})).unwrap();
            assert!(apply_git(&mock.invocation(),"team/repo",operation,&json!({"name":"main"})).is_err());
            assert!(apply_git(&mock.invocation(),"other/repo",operation,&json!({"name":"feature/a"})).is_err());
        }
    }

    #[test]
    fn mutations_use_the_documented_repository_and_item_routes() {
        for (operation, number, expected_method, path) in [
            ("branch-create", None, "POST", "/team/repo/branches"),
            ("pr-create", None, "POST", "/team/repo/pulls"),
            ("pr-edit", Some("23"), "PATCH", "/team/repo/pulls/23"),
            ("issue-create", None, "POST", "/team/issues"),
            ("issue-edit", Some("IABC"), "PATCH", "/team/issues/IABC"),
        ] {
            let data = json!({"name":"feature/a", "source":"main", "title":"Title",
                "body":"", "head":"feature/a", "base":"main"});
            let request = api_change("team/repo", operation, number, &data).unwrap();
            assert_eq!(request.method, expected_method);
            assert_eq!(request.url, format!("{ORIGIN}/api/v5/repos{path}"));
            let payload: Value = serde_json::from_slice(&request.body.unwrap()).unwrap();
            if operation.starts_with("issue") {
                assert_eq!(payload["repo"], "repo");
            }
        }
    }

    #[test]
    fn rejects_refspec_syntax_and_missing_edit_item() {
        assert!(git_ref("tags", "v1:refs/heads/main").is_err());
        assert!(git_ref("heads", "*").is_err());
        assert!(api_change("team/repo", "pr-create", None, &json!({"head":"dev","base":"dev","title":"x"})).is_err());
        assert!(api_change("team/repo", "branch-create", None, &json!({"name":"a..b","source":"main"})).is_err());
        assert!(api_change("team/repo", "issue-edit", None, &json!({"title":"x"})).is_err());
    }
}
