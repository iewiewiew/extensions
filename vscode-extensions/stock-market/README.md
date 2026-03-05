# 股票市场 - VSCode 扩展

这是一个功能全面的 VSCode 扩展，让您可以在开发环境中直接查看实时股票行情、管理自选股列表并分析价格走势。

## 功能特性

### 📊 实时行情面板
- 在专用侧边栏面板中查看实时股票价格
- 同时跟踪多只股票
- 通过颜色编码指标显示价格变化（绿色表示上涨，红色表示下跌）
- 显示关键指标：当前价格、涨跌幅、成交量、市值

### 📈 交互式价格图表
- **分时图**：查看小时级价格波动
- **日K线图**：分析30天价格历史
- **周K线图**：追踪52周表现
- **月K线图**：回顾5年历史趋势
- 基于 Chart.js 提供流畅的交互式可视化效果

### 📝 自选股管理
- 添加美股、港股和A股市场股票
- 编辑股票代码和名称
- 带确认对话框删除股票
- 导入、导出统一 JSON，与 Chrome、IDEA 插件交换自选股
- 持久化存储 - 您的自选股列表在会话间保持保存

### ⚡ 快速访问与自动化
- **键盘快捷键**：`Ctrl+Shift+S` (Windows/Linux) 或 `Cmd+Shift+S` (macOS) 切换面板
- **状态栏小部件**：底部状态栏中的紧凑自选股显示
  - 显示：名称前2个字符、当前价格、涨跌幅
  - 悬停查看详情：完整名称、代码、最高价、最低价、开盘价、昨收价
  - 点击打开股票管理面板
- 可配置的自动刷新间隔（10-300秒）
- 面板标题中的一键刷新按钮
- 点击任意股票查看详细价格分析

## 使用方法

### 打开扩展
1. 点击活动栏（左侧边栏）中的 **股票市场** 图标
2. 或使用键盘快捷键：`Ctrl+Shift+S` / `Cmd+Shift+S`

### 添加股票到自选股列表

#### 方法一：搜索（推荐）🔍
1. 点击自选股面板标题中的 **搜索** 图标（放大镜）
2. 输入股票名称、代码或关键词（例如 "Apple"、"沙特 ETF"、"腾讯"、"SPY"）
3. 从搜索结果中选择
4. 股票将自动添加到您的自选股列表

**支持的搜索：**
- ✅ 股票代码：`AAPL`、`TSLA`、`600519`
- ✅ 公司名称：`Apple`、`腾讯`、`贵州茅台`
- ✅ ETF 名称：`沙特 ETF`、`SPDR S&P 500`
- ✅ 模糊匹配：部分匹配也有效！

#### 方法二：手动输入 ➕
1. 点击搜索图标旁边的 **+**（添加）按钮
2. 手动输入股票代码
3. 输入股票名称
4. 选择市场类型：美股、港股或A股
5. 股票将以实时数据添加

### 查看价格详情
- 点击自选股列表中的任意股票以打开详细视图
- 查看综合统计数据和指标
- 在不同图表时间框架之间切换
- 点击 **刷新** 按钮获取最新数据

### 管理您的自选股列表
- **全部刷新**：点击面板标题中的刷新图标
- **编辑股票**：右键点击股票 → 编辑股票
- **删除股票**：右键点击股票 → 删除股票
- 拖放重新排序（即将推出）

## 扩展设置

此扩展贡献了以下 VSCode 设置：

| 设置 | 类型 | 默认值 | 描述 |
|---------|------|---------|-------------|
| `stockMarket.refreshInterval` | 数字 | `30` | 自动刷新间隔（秒）(10-300) |
| `stockMarket.marketType` | 字符串 | `"US"` | 新股票的默认市场类型 |
| `stockMarket.showChangePercent` | 布尔值 | `true` | 在自选股列表中显示百分比变化 |
| `stockMarket.autoRefresh` | 布尔值 | `true` | 启用自动价格刷新 |

修改这些设置的方法：
1. 打开 VSCode 设置 (`Ctrl+,` / `Cmd+,`)
2. 搜索 "Stock Market"
3. 根据需要调整值

## 命令

扩展通过命令面板 (`Ctrl+Shift+P` / `Cmd+Shift+P`) 提供以下命令：

- `Stock Market: Search and Add Stock` - 🔍 按名称/代码搜索股票并添加到自选股列表
- `Stock Market: Add Stock Manually` - ➕ 手动输入股票详细信息以添加
- `Stock Market: Refresh Watchlist` - ↻ 手动刷新所有股票价格
- `Stock Market: Remove Stock from Watchlist` - ❌ 删除选定的股票
- `Stock Market: Edit Stock` - ✏️ 编辑股票代码或名称
- `Stock Market: Show Price Details` - 📊 打开带有图表的详细价格面板
- `Stock Market: Toggle Stock Market Panel` - 显示/隐藏主面板

## 键盘快捷键

| 操作 | Windows/Linux | macOS |
|--------|--------------|-------|
| 切换面板 | `Ctrl+Shift+S` | `Cmd+Shift+S` |

## 要求

无需外部 API 密钥！该扩展使用 **新浪财经 API** (http://hq.sinajs.cn/) 获取实时市场数据。

### 数据源
此扩展直接集成新浪财经的免费 API，提供：
- ✅ 实时股票价格
- ✅ 无需 API 密钥
- ✅ 支持美股、港股和A股市场
- ✅ 自动数据刷新

### 市场覆盖范围
- **美股**：苹果 (AAPL)、特斯拉 (TSLA)、英伟达 (NVDA) 等
- **港股**：腾讯 (0700)、阿里巴巴 (9988) 等
- **A股**：贵州茅台 (600519)、五粮液 (000858) 等

## 已知问题

- **API 可用性**：依赖新浪财经 API 的可用性。如果 API 不可用，数据将不会更新。
- **交易时间**：实时数据仅在股市交易时间内更新。非交易时间显示最后收盘价。
- **HTTP vs HTTPS**：VSCode 可能会阻止 HTTP 请求。如果遇到问题，您可能需要配置 CORS 或代理设置。
- **数据延迟**：根据交易所规则，某些市场可能有15分钟的数据延迟。
- **图表数据**：历史图表数据目前是模拟的。计划集成真实的历史数据。

请在我们的 [GitHub 仓库](https://github.com/yourusername/stock-market/issues) 上报告问题。

## 发布说明

### 0.0.1 - 初始版本
- ✅ 带树形视图的侧边栏自选股面板
- ✅ **🔍 股票模糊搜索** - 按代码、名称或关键词搜索（支持中英文）
- ✅ 添加、编辑和删除股票
- ✅ 支持美股、港股和A股市场
- ✅ **来自新浪财经 API 的实时数据** (http://hq.sinajs.cn/)
- ✅ 可配置间隔的自动刷新
- ✅ 带图表的交互式价格详情面板
- ✅ 多种图表类型：分时、日K、周K、月K
- ✅ 可配置的刷新间隔
- ✅ 用于快速访问的键盘快捷键
- ✅ 颜色编码的价格指示器
- ✅ 持久化的自选股存储
- ✅ 无需 API 密钥
- ✅ 内置包含热门股票和ETF的股票数据库

### 计划功能
- [ ] 真实 API 集成（自带 API 密钥）
- [ ] 技术指标（MA、MACD、RSI）
- [ ] 新闻Feed集成
- [ ] 价格提醒和通知
- [ ] 投资组合跟踪
- [x] 导入、导出自选股 JSON
- [ ] 自定义图表时间框架
- [ ] 拖放重新排序

## 代码架构解读

### 项目结构
```
src/
├── extension.ts          # 扩展入口文件，负责初始化和命令注册
├── stockDataProvider.ts  # 数据提供层，处理股票数据获取和解析
├── watchlistPanel.ts     # 自选股面板，实现树形视图显示
├── priceDetailsPanel.ts  # 价格详情面板，展示图表和详细数据
├── statusBarWatchlist.ts # 状态栏组件，显示简化的股票信息
├── stockSearchService.ts # 搜索服务，提供股票搜索功能
├── stockFormat.ts        # 格式化工具，统一数据显示格式
├── watchlistTransfer.ts  # 自选股 JSON 校验、迁移与转换
└── test/                 # 测试文件目录
```

### 核心模块说明

#### 1. extension.ts - 扩展入口
**职责**：
- 扩展激活时的初始化工作
- 注册所有命令和事件监听器
- 管理全局状态和定时器
- 设置默认自选股列表

**关键功能**：
```typescript
// 激活函数 - 扩展启动时执行
export function activate(context: vscode.ExtensionContext) {
    // 1. 确保默认自选股存在
    ensureDefaultWatchlist(context);
    
    // 2. 创建数据提供者
    watchlistProvider = new WatchlistTreeDataProvider();
    
    // 3. 注册树视图提供者
    vscode.window.registerTreeDataProvider('stockMarketWatchlist', watchlistProvider);
    
    // 4. 注册各种命令（刷新、添加、删除等）
    // 5. 设置自动刷新定时器
    // 6. 初始化状态栏组件
}
```

#### 2. stockDataProvider.ts - 数据提供层
**职责**：
- 从新浪财经 API 获取实时股票数据
- 解析不同市场（美股、港股、A股）的数据格式
- 提供数据缓存和批量获取优化
- 定义数据接口类型

**核心类**：
- `StockDataProvider`：单例模式的数据提供者
- `StockData` 接口：定义股票数据结构
- `WatchlistItem` 接口：定义自选股项目结构

**关键技术点**：
```typescript
// HTTP 请求处理 - 支持 GBK 编码解码
import * as iconv from 'iconv-lite';

// 批量获取股票数据
async fetchMultipleStocks(items: WatchlistItem[]): Promise<Map<string, StockData>>

// 解析新浪 API 返回的数据格式
parseSinaResponse(response: string, marketType: string): StockData
```

#### 3. watchlistPanel.ts - 自选股面板
**职责**：
- 实现 VSCode 树形视图提供者接口
- 渲染自选股列表的每个节点
- 处理用户交互（点击、右键菜单）
- 动态更新股票价格和涨跌幅

**核心类**：
- `WatchlistTreeDataProvider`：树形数据提供者
- `StockTreeItem`：单个股票节点项

**关键功能**：
```typescript
class WatchlistTreeDataProvider implements vscode.TreeDataProvider<WatchlistItem> {
    // 获取树的所有元素
    getTreeItems(): WatchlistItem[]
    
    // 获取单个元素的子元素（用于展开）
    getChildren(element?: WatchlistItem): WatchlistItem[]
    
    // 创建树节点
    getTreeItem(element: WatchlistItem): StockTreeItem
    
    // 刷新整个树视图
    refresh(): void
}
```

#### 4. priceDetailsPanel.ts - 价格详情面板
**职责**：
- 创建 Webview 面板显示详细价格信息
- 集成 Chart.js 绘制价格走势图
- 提供多时间维度图表（分时、日K、周K、月K）
- 展示完整的股票统计数据

**技术特点**：
- 使用 HTML/CSS/JavaScript 构建交互式界面
- 通过 Webview API 与 VSCode 通信
- 动态生成图表数据
- 响应式设计适配不同窗口大小

#### 5. statusBarWatchlist.ts - 状态栏组件
**职责**：
- 在 VSCode 底部状态栏显示简化股票信息
- 提供快速访问入口
- 显示关键指标（名称缩写、价格、涨跌幅）
- 悬停显示详细信息

**实现方式**：
```typescript
class StatusBarWatchlist {
    private statusBarItem: vscode.StatusBarItem;
    
    // 更新状态栏显示
    updateDisplay(): void
    
    // 处理点击事件
    handleClick(): void
}
```

#### 6. stockSearchService.ts - 搜索服务
**职责**：
- 提供股票搜索功能
- 维护内置股票数据库
- 支持模糊匹配和多语言搜索
- 管理搜索结果展示

**特性**：
- 支持中英文混合搜索
- 模糊匹配算法
- 分类显示搜索结果（美股、港股、A股、ETF）
- 实时更新搜索建议

#### 7. stockFormat.ts - 格式化工具
**职责**：
- 统一数据格式化逻辑
- 提供价格、百分比、成交量等格式化函数
- 生成工具提示文本
- 处理颜色编码（涨跌标识）

**常用函数**：
```typescript
// 格式化价格
formatPrice(price: number): string

// 格式化涨跌幅
formatChangePercent(changePercent: number): string

// 创建股票工具提示
createStockTooltipMarkdown(item: WatchlistItem, data: StockData): string

// 获取显示标签
getDisplayLabel(item: WatchlistItem): string
```

### 数据流图

```
用户操作
   ↓
extension.ts (命令处理)
   ↓
stockDataProvider.ts (获取数据)
   ↓
watchlistPanel.ts / priceDetailsPanel.ts (显示数据)
   ↓
VSCode UI 更新
```

### 关键技术点

1. **VSCode Extension API**
   - TreeDataProvider：树形视图数据绑定
   - WebviewPanel：自定义面板创建
   - StatusBarItem：状态栏组件
   - Commands：命令注册和执行

2. **网络请求**
   - HTTP/HTTPS 原生模块
   - GBK 编码处理（iconv-lite）
   - 并发请求优化
   - 错误处理和重试机制

3. **数据管理**
   - 单例模式（StockDataProvider）
   - 本地存储（vscode.ExtensionContext）
   - 数据缓存策略
   - 定时刷新机制

4. **UI 渲染**
   - Chart.js 图表库
   - Markdown 格式工具提示
   - 颜色编码系统
   - 响应式布局

### 扩展点

如果您想扩展此插件，可以关注以下方向：

1. **添加新的数据源**：修改 `stockDataProvider.ts` 支持更多 API
2. **增加技术指标**：在 `priceDetailsPanel.ts` 中添加 MA、MACD 等指标
3. **自定义通知**：集成 VSCode 通知系统实现价格提醒
4. **数据分析导出**：在自选股 JSON 之外增加 CSV/Excel 行情导出
5. **投资组合**：跟踪持仓成本和收益

---

## 更多信息

- [VSCode 扩展 API 文档](https://code.visualstudio.com/api)
- [扩展指南](https://code.visualstudio.com/api/references/extension-guidelines)
- [Chart.js 文档](https://www.chartjs.org/docs/)

## 贡献

欢迎贡献！请随时提交 Pull Request。

## 许可证

MIT 许可证 - 详见 LICENSE 文件。

---

**享受在编码时追踪您的股票！** 📈💻
