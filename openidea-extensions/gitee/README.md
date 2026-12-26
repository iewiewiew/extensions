# Gitee for OpenIDEA

在 OpenIDEA 中查看和处理 Gitee 的 PR、Issue、通知、分支与标签。插件由社区维护，使用 Gitee V5 API。

## 首次使用

1. 前往 [Gitee 私人令牌](https://gitee.com/profile/personal_access_tokens) 创建令牌，按需授予仓库、Issue 和通知权限。
2. 在「设置 → 插件 → Gitee」填写令牌并保存，然后返回工具窗口继续。仓库无法访问时，请检查令牌和仓库成员权限。

## 核心功能

- **仓库**：优先识别当前项目的 Gitee `origin`，支持个人、协作和组织仓库的搜索与分页。
- **PR / Issue**：支持筛选、搜索、创建和编辑；PR 可查看描述与代码差异，Issue 可在浏览器打开。
- **分支 / 标签**：支持搜索、创建、删除及从已有分支或标签创建分支。Pull 仅快进，Push 不强制覆盖，均使用本机 Git 凭据。
- **通知**：支持未读、相关和历史通知筛选、标记已读及本次会话免打扰。
- **快捷入口**：编辑器和项目树右键菜单可打开 Gitee 工具窗口或仓库网页。

## 权限说明

- 插件读取当前项目的 Git 远端和分支，在本地保存筛选偏好。私人令牌由 OpenIDEA 的密钥存储管理，用于访问 Gitee API。
- 可选权限 `process:git` 用于运行本机 Git，执行 Pull、Push、删除远端分支及创建或删除标签。同步前请核对当前分支及仓库，推送时可能创建同名远端分支。
- 可选权限 `ide.commands` 用于从首次使用页面打开设置。未授权时可手动进入设置。

## 界面预览

![PR 列表](web/screenshots/pull_request.png)

![Issue 列表](web/screenshots/issue.png)

![分支与标签列表](web/screenshots/branch.png)

## 开发与验证

需要 Rust stable、`wasm32-wasip2` 和对应版本的 OpenIDEA 插件 CLI：

```sh
rustup target add wasm32-wasip2
cargo install --locked --git https://github.com/l0ng-ai/openidea --tag v0.1.55 ide-host --bin openidea-plugin
cargo test --locked
openidea-plugin build
openidea-plugin check .
openidea-plugin link
```

链接后在「设置 → 插件」重新加载。

## 许可证

[MIT](LICENSE)
