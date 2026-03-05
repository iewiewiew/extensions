# Extensions — 多平台股票行情与实用工具集

涵盖 **Chrome 插件、VSCode 扩展、IntelliJ IDEA 插件、OpenIDEA 插件**四端，核心聚焦 A 股 / 港股 / 美股 / 贵金属实时行情，辅以开发测试工具。行情数据来自 **新浪财经免费 API**，分时/K 线来自东方财富公开接口，均无需 API Key。

---

## 目录

- [股市行情（Chrome 插件）](#股市行情chrome-插件)
- [股市行情（VSCode 扩展）](#股市行情vscode-扩展)
- [股市行情（IntelliJ IDEA 插件）](#股市行情intellij-idea-插件)
- [股市行情（OpenIDEA 插件）](#股市行情openidea-插件)
- [Markdown 长图（OpenIDEA 插件）](#markdown-长图openidea-插件)
- [测试工具集（Chrome 插件）](#测试工具集chrome-插件)
- [曼昱加油站（Chrome 插件）](#曼昱加油站chrome-插件)
- [Calendar（VSCode 扩展）](#calendarvscode-扩展)
- [数据源与 API 说明](#数据源与-api-说明)
- [开发指南](#开发指南)

---

## 股市行情（Chrome 插件）

> 目录：`chrome-extensions/stock-market/`

点击浏览器工具栏图标，查看自选股实时行情。

### 功能

| 功能 | 说明 |
|------|------|
| **行情列表** | popup 展示自选股名称、价格、涨跌幅（红涨绿跌） |
| **自动刷新** | 交易时段每 5 秒自动刷新；贵金属自选股全天刷新 |
| **自选股管理** | 搜索添加、删除、拖拽排序（最多 20 支） |
| **行情跳转** | 点击股票在新标签页打开新浪财经详情页 |
| **导出 / 导入** | JSON 格式备份与恢复自选股数据 |
| **贵金属支持** | 国际金价、银价等，支持美元/盎司 → 元/克换算 |

### 自选股代码格式

| 市场 | 格式 | 示例 |
|------|------|------|
| A 股 | `sh600519` / `sz000001` 或纯数字（自动推断） | `600519`、`sh600519` |
| 港股 | `hk` + 5 位数字 | `hk00700`、`hk01810` |
| 美股 | `gb_` + 代码 | `gb_aapl` |
| 贵金属 | `hf_` + 代码 | `hf_xau`（国际金价） |

### 项目结构

```
chrome-extensions/stock-market/
├── manifest.json                  # Manifest V3
├── background/service-worker.js   # 新浪接口代理（fetch + GBK 解码）
├── popup/                         # 行情展示 + 自选股管理
│   ├── popup.html
│   ├── popup.js
│   └── popup.css
├── shared/                        # 公共模块
│   ├── api.js                     # 搜索 / 报价 API 封装
│   ├── search.js                  # 本地库 + 新浪 suggest 搜索
│   ├── storage.js                 # chrome.storage.sync 封装
│   └── utils.js                   # 格式化、解析、交易时段判断
├── rules/sina-referer.json        # declarativeNetRequest 规则
├── import/                        # 导入页面（独立 popup 窗口）
└── assets/                        # 图标
```

### 安装

1. 打开 `chrome://extensions/`，开启「开发者模式」
2. 点击「加载已解压的扩展程序」，选择 `chrome-extensions/stock-market/`

---

## 股市行情（VSCode 扩展）

> 目录：`vscode-extensions/stock-market/`  
> 技术栈：TypeScript + VSCode Extension API + Chart.js

### 功能

#### 实时行情面板
- 侧边栏树形视图展示自选股实时价格、涨跌幅
- 颜色编码（绿涨红跌），支持自定义显示

#### 交互式价格图表
- **分时图**：小时级价格波动
- **日K线**：30 天价格历史
- **周K线**：52 周表现
- **月K线**：5 年历史趋势
- 基于 Chart.js 的 Webview 面板

#### 股票搜索
- 模糊搜索：支持代码、名称、中英文混合
- 数据源：内置股票库 + 新浪 suggest 接口
- 覆盖：美股、港股、A股、ETF

#### 状态栏小部件
- 底部状态栏显示：名称缩写、当前价格、涨跌幅
- 悬停查看详情（开盘价、最高/最低价、昨收价）
- 点击弹出操作菜单（查看详情 / 刷新 / 删除）

#### 键盘快捷键
| 操作 | Windows/Linux | macOS |
|------|:---:|:---:|
| 切换面板 | `Ctrl+Shift+S` | `Cmd+Shift+S` |

### 扩展设置

| 设置 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `stockMarket.refreshInterval` | number | `5` | 自动刷新间隔（秒） |
| `stockMarket.marketType` | string | `CN` | 默认市场类型（US/HK/CN/PM） |
| `stockMarket.showChangePercent` | boolean | `true` | 显示涨跌幅百分比 |
| `stockMarket.autoRefresh` | boolean | `true` | 启用自动刷新 |

### 项目结构

```
vscode-extensions/stock-market/src/
├── extension.ts              # 入口：注册命令、定时器、状态栏
├── stockDataProvider.ts      # 数据层：新浪 API 调用、GBK 解码、解析
├── watchlistPanel.ts         # 树形视图：自选股列表渲染
├── priceDetailsPanel.ts      # Webview 面板：Chart.js 图表
├── statusBarWatchlist.ts     # 状态栏组件
├── stockSearchService.ts     # 搜索服务：本地库 + 新浪 suggest
├── stockFormat.ts            # 格式化工具
└── test/                     # 测试文件
```

### 数据流

```
用户操作 → extension.ts（命令处理）→ stockDataProvider.ts（获取数据）
  → watchlistPanel.ts / priceDetailsPanel.ts（渲染）→ VSCode UI
```

---

## 股市行情（IntelliJ IDEA 插件）

> 目录：`idea-extensions/stock-market/`  
> 技术栈：Kotlin + IntelliJ Platform SDK

### 功能

| 功能 | 说明 |
|------|------|
| **Tool Window** | 右侧边栏实时行情表格 |
| **状态栏小部件** | 底部状态栏显示价格、涨跌幅，点击弹出操作菜单 |
| **搜索添加** | 本地库 + 新浪 suggest 搜索 |
| **行情详情** | 对话框展示完整快照数据（不模拟走势图） |
| **设置面板** | IDEA Settings 中配置刷新间隔、默认市场、显示方式 |
| **市场覆盖** | A 股、港股、美股、贵金属 |

### 项目结构

```
idea-extensions/stock-market/src/main/kotlin/com/github/stockmarket/
├── data/                          # 数据层
│   ├── SinaCodeMapper.kt         # 代码标准化
│   ├── SinaQuoteParser.kt        # 新浪报价解析
│   ├── SinaSearchParser.kt       # 搜索结果解析
│   └── StockRepository.kt        # 数据仓库
├── model/                         # 数据模型
│   ├── MarketType.kt
│   ├── StockQuote.kt
│   ├── StockSearchResult.kt
│   └── WatchlistItem.kt
├── service/                       # 业务服务
│   ├── StockMarketService.kt     # 核心服务
│   └── StockSettingsState.kt     # 持久化设置
├── settings/                      # 设置界面
│   ├── StockSettingsConfigurable.kt
│   └── StockSettingsPanel.kt
├── statusbar/                     # 状态栏
│   ├── StockStatusBarWidget.kt
│   └── StockStatusBarWidgetFactory.kt
├── ui/                            # UI 组件
│   ├── StockToolWindowFactory.kt
│   ├── StockDetailsDialog.kt
│   ├── StockDialogs.kt
│   ├── StockTableModel.kt
│   └── WatchlistPanel.kt
└── util/StockFormatter.kt         # 格式化工具
```

### 开发运行

```bash
cd idea-extensions/stock-market
./gradlew test           # 运行测试
./gradlew runIde         # 启动 IDEA 开发实例
./gradlew buildPlugin    # 打包插件
```

---

## 股市行情（OpenIDEA 插件）

> 版本 0.0.1，需要 OpenIDEA 0.1.55+（插件 API 1.18）。

> 目录：`openidea-extensions/stock-market/`  
> 技术栈：Rust → WebAssembly（`wasm32-wasip2`）+ WebView 页面

### 功能

| 功能 | 说明 |
|------|------|
| **行情窗** | 右侧工具窗四列报价：名称/代码（上下两行合并一列）、现价、涨跌幅、涨跌额；现价按涨跌方向着色，悬停看最高/最低/昨收/今开 |
| **定时刷新** | 页面计时器按设置间隔（默认 15 秒，5–300 秒），仅交易时段跑；贵金属 24 小时 |
| **搜索添加** | 代码 / 中文名 / 拼音（`600519`、`茅台`、`gzmt`、`00700`、`AAPL`、`XAU`） |
| **删除与排序** | 选中删除；拖拽顺序落库；点表头只是临时排序 |
| **状态栏** | 首条自选价格与涨跌，点击打开行情窗 |
| **分时 / K 线** | 点行展开分时，可切日 K / 周 K / 月 K；悬停看点位 |
| **贵金属换算** | 美元/盎司 ⇄ 元/克 一键切换（新浪 USDCNY 实时汇率，默认按元/克显示） |
| **导入导出** | `stock-market-watchlist` v1，与 Chrome / VSCode / IDEA 三端互导 |

### 数据与权限

- 报价与搜索：新浪财经公开接口（`hq.sinajs.cn`、`suggest3.sinajs.cn`，GBK，需 Referer）
- 图表：东方财富 `push2his.eastmoney.com`（UTF-8 JSON）
- 能力：`storage` 必需；三个 `net:` 均可选，拒绝后只降级为无行情 / 无图表

### 安装

```bash
cd openidea-extensions/stock-market
openidea-plugin link        # 开发期：链接目录
```

打开 **Settings › Plugins**，点 **Review Permissions… → Allow**，Find Action 执行「行情：打开行情窗」。

本地打包（私钥只留本机，不入仓库）：

```bash
openidea-plugin pack . --key ~/secrets/iewiewiew.key --publisher iewiewiew
```

产物 `iewiewiew.stock-market-0.0.1.oiplugin`，通过 Settings › Plugins › ⚙ › Install Plugin from Disk 安装。

### 开发运行

```bash
cd openidea-extensions/stock-market
cargo test              # 46 单元/契约 + 10 页面协议 + 3 刷新链路
openidea-plugin build   # 构建 wasm 并校验包
openidea-plugin check   # 只校验
```

详细说明见 [OpenIDEA 插件开发文档](docs/OpenIDEA插件开发文档.md)。

---

## Markdown 长图（OpenIDEA 插件）

在 OpenIDEA 0.1.55 或更高版本中，从编辑器或项目树右键选择「导出长图」。导出弹窗显示进度，完成后自动打开 PNG 保存对话框。

输出为 1080 像素宽的 PNG，包含未保存的 Markdown 修改。安装、权限和本地构建见 [插件 README](openidea-extensions/markdown-to-image/README.md)。

---

## 测试工具集（Chrome 插件）

> 目录：`chrome-extensions/test-toolkit/`

### 功能

- **测试数据生成**：身份证、手机号、邮箱、姓名、银行卡、地址、UUID、日期时间、随机字符串
- **计算器**：加减乘除、正负号、百分比、小数点、连续运算

### 打包

```bash
cd chrome-extensions/test-toolkit
./package.sh
```

---

## 曼昱加油站（Chrome 插件）

> 目录：`chrome-extensions/wangmanyu/`

每日浏览王曼昱图片与语录，带来自我激励。

### 功能

- 图片轮播（6 张），附带励志语录
- 一键跳转资讯站 [wangmanyu.top](https://wangmanyu.top)
- 微信小程序入口：ManYu209

---

## Calendar（VSCode 扩展）

> 目录：`vscode-extensions/vscode-calendar/`  
> 兼容 VSCode、Cursor、VSCodium 等基于 VSCode 的编辑器

### 功能

- 资源管理器侧边栏显示当月日历
- 鼠标悬停查看日期详情
- 切换月份
- 适配编辑器主题颜色

### 打包安装

```bash
cd vscode-extensions/vscode-calendar
npm install
npm run package                    # 生成 .vsix
code --install-extension *.vsix    # 安装
```

---

## 数据源与 API 说明

所有行情插件均使用 **新浪财经免费 API**，无需注册或 API Key。

| 接口 | 用途 | 说明 |
|------|------|------|
| `http://hq.sinajs.cn/list=` | 实时报价 | 需设置 Referer 为 `https://finance.sina.com.cn/` |
| `http://suggest3.sinajs.cn/suggest` | 股票搜索 | 支持模糊搜索，返回建议匹配 |

### 技术要点

- **编码**：新浪 API 返回 GBK 编码，需解码为 UTF-8
- **Referer 校验**：Chrome 插件通过 `declarativeNetRequest` 规则注入；VSCode/IDEA 插件在 HTTP 请求头中设置
- **贵金属换算**：美元/盎司 → 元/克（1 金衡盎司 = 31.1034768 克），使用 USDCNY 汇率实时换算
- **交易时段检测**：A 股（9:15-15:00）和港股（9:30-12:00、13:00-16:00），非交易时段停止自动刷新；贵金属全天刷新

---

## 开发指南

### 环境要求

| 平台 | 要求 |
|------|------|
| Chrome 插件 | 现代浏览器（Chrome 88+） |
| VSCode 扩展 | Node.js 18+、VSCode 1.85+ |
| IDEA 插件 | JDK 21、Gradle |
| OpenIDEA 插件 | Rust stable、`wasm32-wasip2`、OpenIDEA 0.1.55、`openidea-plugin` |

### 快速开始

```bash
# 克隆仓库
git clone <repo-url>
cd extensions

# Chrome 插件开发：直接加载源码目录即可

# VSCode 扩展开发
cd vscode-extensions/stock-market
npm install
npm run compile    # 编译 TypeScript
code .             # 在 VSCode 中打开，按 F5 启动调试

# IDEA 插件开发
cd idea-extensions/stock-market
./gradlew runIde   # 启动开发实例

# OpenIDEA 插件开发
cd openidea-extensions/stock-market
cargo test && openidea-plugin build
openidea-plugin link      # 链接到本机 IDE
```

### 文档

各子项目的详细文档位于 `docs/` 目录：
- [Chrome 插件开发文档](docs/Chrome插件开发文档.md)
- [VSCode 插件开发文档](docs/VSCode插件开发文档.md)
- [IDEA 插件开发文档](docs/IDEA插件开发文档.md)

---

## 许可证

MIT