# Extensions

多平台插件集合，覆盖 Chrome、VS Code、IntelliJ IDEA、OpenIDEA 和 DeepSeek Harness（DSH）。主要包含股票行情、Gitee 开发协作、文档导出与实用工具。

## 插件导航

插件标识用于版本与发布脚本，详细功能和安装说明见各目录 README。点击截图可查看大图。VS Code 和 DSH 的行情截图使用示例数据。

| 插件标识                         | 目录                                                                             | 核心功能                          |                                                                                      截图                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------ | ----------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| `chrome/stock-market`        | [chrome-extensions/stock-market](chrome-extensions/stock-market)               | 四市场行情、自选管理、导入导出               |                        [<img src="docs/screenshots/chrome-stock-market.png" alt="Chrome 自选股" width="170">](docs/screenshots/chrome-stock-market.png)                         |
| `vscode/stock-market`        | [vscode-extensions/stock-market](vscode-extensions/stock-market)               | 行情面板、状态栏、分时与 K 线              |                       [<img src="docs/screenshots/vscode-stock-market.png" alt="VS Code 行情详情" width="170">](docs/screenshots/vscode-stock-market.png)                        |
| `idea/stock-market`          | [idea-extensions/stock-market](idea-extensions/stock-market)                   | 工具窗、状态栏、行情快照                  |                       [<img src="docs/screenshots/idea-stock-market.png" alt="IntelliJ IDEA 自选股" width="170">](docs/screenshots/idea-stock-market.png)                       |
| `openidea/stock-market`      | [openidea-extensions/stock-market](openidea-extensions/stock-market)           | Rust/WASM 行情窗、图表、自选互导         | [<img src="openidea-extensions/stock-market/static/image/stock-market.png" alt="OpenIDEA 行情窗口" width="170">](openidea-extensions/stock-market/static/image/stock-market.png) |
| `dsh/stock-market`           | [dsh-extensions/stock-market](dsh-extensions/stock-market)                     | 侧栏行情、Agent 工具、自选互导            |                            [<img src="docs/screenshots/dsh-stock-market.png" alt="DSH 行情弹窗" width="170">](docs/screenshots/dsh-stock-market.png)                             |
| `openidea/gitee`             | [openidea-extensions/gitee](openidea-extensions/gitee)                         | PR、Issue、通知、分支与标签管理           |     [<img src="openidea-extensions/gitee/web/screenshots/pull-request.png" alt="Gitee 合并请求列表" width="170">](openidea-extensions/gitee/web/screenshots/pull-request.png)      |
| `openidea/markdown-to-image` | [openidea-extensions/markdown-to-image](openidea-extensions/markdown-to-image) | Markdown/HTML 导出 PNG、JPEG、PDF | [<img src="openidea-extensions/markdown-to-image/static/images/右键导出长图.png" alt="Markdown 导出菜单" width="170">](openidea-extensions/markdown-to-image/static/images/右键导出长图.png) |
| `chrome/test-toolkit`        | [chrome-extensions/test-toolkit](chrome-extensions/test-toolkit)               | 测试数据生成与计算器                    |                       [<img src="docs/screenshots/chrome-test-toolkit.png" alt="Chrome 测试数据生成" width="170">](docs/screenshots/chrome-test-toolkit.png)                       |
| `vscode/calendar`            | [vscode-extensions/vscode-calendar](vscode-extensions/vscode-calendar)         | 侧边栏日历与月份切换                    |                           [<img src="docs/screenshots/vscode-calendar.png" alt="VS Code 侧边栏日历" width="170">](docs/screenshots/vscode-calendar.png)                           |
| `chrome/wangmanyu`           | [chrome-extensions/wangmanyu](chrome-extensions/wangmanyu)                     | 图片轮播与励志语录                     |                             [<img src="docs/screenshots/chrome-wangmanyu.png" alt="曼昱加油站台历" width="170">](docs/screenshots/chrome-wangmanyu.png)                             |

## 本地开发

克隆仓库并查看插件及版本：

```sh
git clone https://github.com/iewiewiew/extensions.git
cd extensions
node scripts/version.mjs list
```

根目录脚本需要 Node.js 22+；各插件的编译环境和完整调试步骤见各自 README。

| 平台 | 本地入口 |
| --- | --- |
| Chrome | 在 `chrome://extensions` 开启开发者模式，加载对应源码目录 |
| VS Code | 在插件目录执行 `npm ci`，按 README 启动调试 |
| IntelliJ IDEA | 在插件目录执行 `./gradlew runIde` |
| OpenIDEA | 在插件目录执行 `cargo test --locked && openidea-plugin build && openidea-plugin link` |
| DSH | 执行 `npm test`，然后在 Plugins → Add plugin 中选择插件目录 |

## 版本与发布

- 每个插件独立使用三段语义化版本 `X.Y.Z`，补丁修复升级 Patch，兼容新增功能升级 Minor，不兼容变更升级 Major。
- Git 标签统一为 `<平台>-<插件名>-vX.Y.Z`，例如 `openidea-gitee-v0.1.0`；不同平台、不同插件互不复用版本序列。
- 插件清单是版本权威来源。新插件放在对应平台目录下，使用小写短横线目录名，并提供清单、`README.md` 和 `CHANGELOG.md`。
- 构建产物输出到已忽略的 `release-artifacts/`。签名、上传和市场发布需人工确认，密钥与令牌不得入库。

在仓库根目录执行：

```sh
node scripts/version.mjs list                    # 查看插件、版本与标签
node scripts/validate.mjs all                    # 校验全部清单和版本关系
node --test scripts/version.test.mjs             # 测试版本脚本
node scripts/release.mjs openidea/gitee --dry-run # 预览指定插件发布
```

完整升级、严格校验、打包和发布规则见 [docs/文档集合/RELEASE.md](docs/文档集合/RELEASE.md)。

## 许可证

[MIT](LICENSE)
