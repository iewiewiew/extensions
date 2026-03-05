# Extensions

多平台插件集合，覆盖 Chrome、VS Code、IntelliJ IDEA、OpenIDEA 和 DeepSeek Harness（DSH）。主要包含股票行情、Gitee 开发协作、文档导出与实用工具。

## 插件导航

插件标识用于版本与发布脚本，详细功能和安装说明见各目录 README。

| 插件标识 | 目录 | 核心功能 |
| --- | --- | --- |
| `chrome/stock-market` | [chrome-extensions/stock-market](chrome-extensions/stock-market) | 四市场行情、自选管理、导入导出 |
| `vscode/stock-market` | [vscode-extensions/stock-market](vscode-extensions/stock-market) | 行情面板、状态栏、分时与 K 线 |
| `idea/stock-market` | [idea-extensions/stock-market](idea-extensions/stock-market) | 工具窗、状态栏、行情快照 |
| `openidea/stock-market` | [openidea-extensions/stock-market](openidea-extensions/stock-market) | Rust/WASM 行情窗、图表、自选互导 |
| `dsh/stock-market` | [dsh-extensions/stock-market](dsh-extensions/stock-market) | 侧栏行情、Agent 工具、自选互导 |
| `openidea/gitee` | [openidea-extensions/gitee](openidea-extensions/gitee) | PR、Issue、通知、分支与标签管理 |
| `openidea/markdown-to-image` | [openidea-extensions/markdown-to-image](openidea-extensions/markdown-to-image) | Markdown/HTML 导出 PNG、JPEG、PDF |
| `chrome/test-toolkit` | [chrome-extensions/test-toolkit](chrome-extensions/test-toolkit) | 测试数据生成与计算器 |
| `vscode/calendar` | [vscode-extensions/vscode-calendar](vscode-extensions/vscode-calendar) | 侧边栏日历与月份切换 |
| `chrome/wangmanyu` | [chrome-extensions/wangmanyu](chrome-extensions/wangmanyu) | 图片轮播与励志语录 |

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

完整升级、严格校验、打包和发布规则见 [docs/RELEASE.md](docs/RELEASE.md)。

## 数据与约定

- 股票行情覆盖 A 股、港股、美股和贵金属。Chrome、VS Code、IDEA、OpenIDEA 以新浪为主，DSH 以东方财富为主、新浪兜底；图表按需使用东方财富，均无需 API Key。
- Gitee 使用 V5 API 和用户私人令牌，令牌由宿主安全存储，不写入仓库。
- 根 README 只承担项目导航；功能细节、权限和故障处理保存在各插件 README，避免重复维护。
- 源码、截图和运行资源按插件归档，生成物、缓存及本地密钥不提交。

## 文档

- [发布规范](docs/RELEASE.md)
- [Chrome 插件开发](docs/插件开发/Chrome插件开发文档.md)
- [VS Code 插件开发](docs/插件开发/VSCode插件开发文档.md)
- [IntelliJ IDEA 插件开发](docs/插件开发/IDEA插件开发文档.md)
- [OpenIDEA 插件开发](docs/插件开发/OpenIDEA插件开发文档.md)

## 许可证

[MIT](LICENSE)
