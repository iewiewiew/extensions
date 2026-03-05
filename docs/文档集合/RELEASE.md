# 插件发布规范

每个插件独立发版。以下命令在仓库根目录执行，需要 Git 和 Node.js 22 或更高版本。脚本只修改本地文件或构建校验包，不提交、不打标签、不签名、不上传。

## 命名与版本

- 清单使用三段数字 `X.Y.Z`，不带 v 或前导零。修复升级 patch，兼容新增功能升级 minor，不兼容变更升级 major，升级高位后低位归零。
- Git 标签为 `<平台>-<插件名>-vX.Y.Z`，Release 标题为 `[平台] 产品名 vX.Y.Z`。同一产品的不同平台独立计数，下载链接固定到对应标签。
- 平台取目录名前缀，插件名取子目录名，重复的平台前缀只保留一次。如 `vscode-extensions/vscode-calendar` 对应 `vscode/calendar` 和 `vscode-calendar-v0.0.1`。
- 不移动、删除或复用已发布标签。历史标签 `v1.0.0` 和 `v1.0.1` 保留，不参与单个插件的版本比较。

| 平台 | 权威版本文件 | 同步内容 | 构建工具与产物 |
| --- | --- | --- | --- |
| chrome | manifest.json | 更新日志 | zip、unzip，生成 ZIP |
| vscode | package.json | package-lock.json 根版本及根包 | npm、vsce、unzip，生成 VSIX |
| idea | gradle.properties | 更新日志 | JDK 21、Gradle Wrapper、unzip，生成 ZIP |
| openidea | plugin.toml | Cargo.toml、Cargo.lock 本包、change-notes | Rust、wasm32-wasip2、openidea-plugin、unzip，生成未签名 OIPlugin |
| dsh | package.json | 收录文件中的 tarball 地址 | npm、tar，生成 TGZ |

## 版本管理

```sh
node scripts/version.mjs list
node scripts/validate.mjs all
node --test scripts/version.test.mjs
```

新增插件应放在平台目录下，目录名使用小写短横线，提供清单、README.md 和 CHANGELOG.md。脚本按目录发现插件。新增构建方式和资源类型时检查 scripts/release.mjs 中的打包规则，显示名见 scripts/plugins.mjs。

首次发布现有版本时直接预检。后续在目标插件的 CHANGELOG.md 中将变更写入 `## [Unreleased]`，以下以 Gitee 的下一次修复为例。

```sh
node scripts/version.mjs openidea/gitee patch --dry-run
node scripts/version.mjs openidea/gitee patch
git diff -- openidea-extensions/gitee
```

patch 可替换为 minor、major 或明确的更高版本，如 1.0.0。升级后日志归入对应的 `## [X.Y.Z]` 小节，保留空的 Unreleased。缺少说明时会生成占位文案，严格预检前需补全，OpenIDEA 同时检查 change-notes。

仅需按清单修复从属字段时使用 `node scripts/version.mjs openidea/stock-market sync --dry-run` 预览，去掉 --dry-run 后执行，不递增版本。

## 校验和打包

```sh
node scripts/validate.mjs openidea/gitee --strict
node scripts/release.mjs openidea/gitee --dry-run
node scripts/release.mjs openidea/gitee --strict
```

- validate 检查清单、同步文件、文档与本地标签。release --dry-run 预览标签和发行说明。严格模式遇到同名标签、占位发布者或待填写的说明会失败。本地试打包可不加 --strict，警告会保留在输出中。版本落后或文件不一致始终失败。
- Chrome 按白名单打包 Git 已跟踪的运行资源。VSCode 须先在插件目录执行 npm ci 并确保 vsce 可用。现有测试在构建时执行，缺少测试的 Chrome 插件和 Calendar 使用 JS 语法检查。IDEA 和 OpenIDEA 首次构建可能需要下载依赖。
- 每次输出到独立的 `release-artifacts/<标签>-<随机后缀>/`，校验成功后包含 RELEASE.md、SHA256SUMS 和安装包。在该目录执行 `shasum -a 256 -c SHA256SUMS` 核对。失败目录不用于分发，签名改变文件内容后应重新生成校验值。
- PR 工作流只做版本检查与脚本测试。手动工作流输入插件标识后预览并严格检查，只申请只读权限。

## 人工确认

核对远端标签、市场已有版本、目标账号、代码提交、安装体验和更新说明。确认后才可提交代码、基于指定提交创建标签、按平台要求签名并上传市场及对应 GitHub Release。密钥和令牌不得入库。
