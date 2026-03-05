# Extensions

跨平台插件集合，覆盖 Chrome、VS Code、IntelliJ IDEA、OpenIDEA 和 DeepSeek Harness（DSH）。插件相互独立，各自维护版本、清单和安装说明。

行情插件覆盖 A 股、港股、美股与贵金属，自选股 JSON 可在各端之间导入导出；Gitee 插件同时提供 OpenIDEA 和 DSH 版本。

## 核心功能

| 平台 | 插件 | 目录 | 主要功能 |
|---|---|---|---|
| Chrome | 股市行情 | [chrome-extensions/stock-market](chrome-extensions/stock-market) | A 股、港股、美股、贵金属行情；自选管理；JSON 导入导出 |
| Chrome | 测试工具集 | [chrome-extensions/test-toolkit](chrome-extensions/test-toolkit) | 测试数据生成；计算器 |
| Chrome | 曼昱加油站 | [chrome-extensions/wangmanyu](chrome-extensions/wangmanyu) | 台历；照片轮播；励志语录 |
| VS Code | 股市行情 | [vscode-extensions/stock-market](vscode-extensions/stock-market) | 侧栏行情；分时与 K 线；状态栏 |
| VS Code | Calendar | [vscode-extensions/vscode-calendar](vscode-extensions/vscode-calendar) | 资源管理器侧栏日历；月份切换 |
| IntelliJ IDEA | 股市行情 | [idea-extensions/stock-market](idea-extensions/stock-market) | Tool Window；状态栏；行情快照详情 |
| OpenIDEA | 股市行情 | [openidea-extensions/stock-market](openidea-extensions/stock-market) | Rust/WASM 行情窗；分时与 K 线；自选互导 |
| OpenIDEA | Gitee | [openidea-extensions/gitee](openidea-extensions/gitee) | PR/Issue；通知；分支与标签；变更预览 |
| OpenIDEA | Markdown 长图 | [openidea-extensions/markdown-to-image](openidea-extensions/markdown-to-image) | Markdown/HTML 导出 PNG、JPEG、PDF |
| DSH | 股市行情 | [dsh-extensions/stock-market](dsh-extensions/stock-market) | 输入框行情弹窗；Agent 工具；自选互导 |
| DSH | Gitee | [dsh-extensions/gitee](dsh-extensions/gitee) | 待办；PR/Issue；分支与标签；令牌设置 |

## 快速开始

```sh
git clone https://github.com/iewiewiew/extensions.git
cd extensions
```

本地构建需要 Node.js/npm（VS Code、DSH）、Rust stable（OpenIDEA）和 JDK（IntelliJ IDEA）；Chrome 插件直接加载源码。

| 平台 | 本地运行 |
|---|---|
| Chrome | 打开 `chrome://extensions`，开启开发者模式，点击「加载已解压的扩展程序」，选择对应插件目录；无需构建 |
| VS Code | 在插件目录执行 `npm ci`，用 VS Code 打开该目录，按 `F5` 启动扩展开发宿主 |
| IntelliJ IDEA | `cd idea-extensions/stock-market && ./gradlew runIde` |
| OpenIDEA | 在 `openidea-extensions/stock-market`（或 `gitee`、`markdown-to-image`）执行 `cargo test --locked && openidea-plugin build && openidea-plugin link`；需要 Rust stable、`wasm32-wasip2`、OpenIDEA 0.1.55+ 和 `openidea-plugin` CLI |
| DSH | 在 `dsh-extensions/stock-market`（或 `gitee`）执行 `npm test`；在 DSH 的 **Plugins → Add plugin** 中选择插件目录；DSH 版本要求见各插件 `package.json` 的 `engines.dsh` |

各插件的权限、配置、数据源、CLI 安装和构建参数见对应目录的 README。插件版本以各自目录中的版本声明为准。

## 许可证

[MIT](LICENSE)
