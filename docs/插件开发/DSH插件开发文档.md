# 股市行情 · DeepSeek Harness 插件方案

> 状态：方案（未实施）。目标：在 DSH 里获得与 Chrome / VSCode / IDEA / OpenIDEA 四端同源的自选股行情，并把行情变成 Agent 可调用的能力。
> 参考实现：`openidea-extensions/stock-market/`（视图与交互）、`chrome-extensions/stock-market/shared/transfer.js`（自选股交换格式）。

## 1. 结论

| 项 | 选择 |
|---|---|
| 插件形态 | 本地 bundle 包（Host 半 + Client 半），双半同柜 |
| 入口 | 右侧栏「行情」标签页（`sidebar.right.pane.tab`）+ 设置页（`settings.section`） |
| Agent 能力 | 工具 `stock_quote`、`stock_watchlist`（可选 `stock_chart`） |
| 数据源 | 东方财富公开接口（UTF-8 JSON、`Access-Control-Allow-Origin: *`、无 Referer、无 GBK；报价与分时都在 `push2` 主机） |
| 自选股存储 | 插件自有 JSON 文档（`$DSH_HOME/stock-market/watchlist.json`），原子写 |
| 互导 | 沿用 `stock-market-watchlist` v1，与四端双向互导 |
| 目录 | `dsh-extensions/stock-market/` |

## 1.1 已定的四条取舍

讨论后定稿，实施按这四条走：

| 议题 | 结论 | 依据 |
|---|---|---|
| 贵金属换算 | **不做**默认换算；要元/克请直接加原生标的 `118.AU9999`（黄金9999）/ `113.aum`（沪金主连） | 实测折算 808.52 元/克 vs 上金所 807.40（差 1.1 元/克 ≈0.14%），误差来自离岸/在岸汇率口径、SGE 升贴水与纯度；为一个小数点引入第二个汇率源不值 |
| 全局面板 | **不做**；只做右栏 tab | 全局面板占 root-scoped `main` 的 `conversation` key，选中面板即主栏换成面板，聊天消失——与「边聊边看」冲突 |
| 工具输入 | `codes` 可省（省略读自选）；必须回传 `resolved` 与候选，板块（`BK`）过滤 | suggest 把板块当首条返回（「银行」→ `90.BK0475`）；「平安」只回平安银行，盲取首条会把板块指数当个股报价 |
| 限频 | 单通道 + single-flight + 时段 TTL + 指数退避；**不做**每调用方配额 | 面板与工具共用缓存即已把成本压平；配额只会制造「查不到」的失败面 |

## 2. 与四端的差异（为什么值得单独做）

- **工具化**：Agent 可直接回答「茅台现在多少」「自选股今天谁涨得最多」，不必打开面板；这是 IDE 插件做不到的部分。
- **常驻右栏**：与内置浏览器、cost-meter 共用同一套 `sidebar.right` 标签宿主，聊天中扫一眼即可，不占主栏。
- **宿主集成**：主题 token、locale、Plugins 页清单、图标与详情页都走 DSH 原生机制；不引入 iframe。

## 3. 架构

```
Host (index.js)
  ├─ quote-service   fetch → 解析 → 5s 缓存 → 订阅广播
  ├─ watchlist-store $DSH_HOME/stock-market/watchlist.json（tmp+rename 原子写）
  ├─ routes          POST /plugins/stock-market/rpc（单入口方法分派）
  └─ tools           stock_quote / stock_watchlist
        ▲ 同源 fetch（带宿主 cookie）
Client (client.js)
  ├─ ctx.sidebarRightTabs.register({ id, kind: 'stock-market' })
  ├─ ctx.slots.register({ name: 'sidebar.right.pane.tab', key: id }) → Panel
  └─ ctx.slots.register({ name: 'settings.section', id })          → 设置页
```

**为什么走宿主 route 而不是客户端直连东财**：接口虽然带 `ACAO: *`，但宿主是唯一缓存点，面板轮询与 Agent 工具共用同一份数据与限频，避免两个实现各写一遍解析。客户端只在 route 不可用时降级直连（可选）。

## 4. 数据源（2026-12-09 实测）

| 用途 | 接口 | 结果 |
|---|---|---|
| 代码/名称/拼音搜索 | `https://searchapi.eastmoney.com/api/suggest/get?input=<kw>&type=14&token=D43BF722C8E33BDC906FB84D85E326E8` | 直接返回 `QuoteID`：`1.600519`、`116.00700`、`105.AAPL`、`122.XAU` |
| 批量报价（四市场一次拿） | `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=<a,b,c>&fields=f1,f2,f3,f4,f6,f12,f13,f14,f124&ut=fa5fd1943c7b386f172d6893dbfba10b` | 实测 `122.XAU` 3766.05 +0.19%、`116.00700` 348.0 −0.4%、`1.600519` 1523.0 +1.4% |
| 分时 | `https://push2.eastmoney.com/api/qt/stock/trends2/get?secid=<id>&ndays=1&fields2=f51,f53,f56` | 返回 `"2026-12-09 09:30,1510.00,479"` 序列（实测 241 点） |
| 元/克原生标的 | `118.AU9999`（黄金9999，807.40）、`113.aum`（沪金主连，808.20） | 想要元/克直接加这两条，不走折算 |

> 实测 `push2his` 会间歇性直接断连（`curl: (52) Empty reply`），而 `push2` 同时提供 trends2，所以分时与报价共用一个主机。

- 报价字段：`f2` 现价、`f3` 涨跌幅%、`f4` 涨跌额、`f12` 代码、`f13` 市场号、`f14` 名称、`f124` 行情时间戳。
- 贵金属不再需要新浪 `hf_XAU`：搜索 `伦敦金` 直接得到 `122.XAU`（黄金/美元），`122.XAG` 为白银。
- 交易时段判断沿用 `openidea-extensions/stock-market/src/session.rs` 的分钟表（CN 9:15–11:30/13–15、HK 9:30–12/13–16、US 夏令 21:30–04:00、PM 24h），在 Node 侧用 `Intl` 固定 `Asia/Shanghai` 换算，避免依赖本机时区。
- 趋势/K 线对贵金属可能缺失：图表缺数据时退化为纯报价行，不报错。

## 5. 目录与文件

```
dsh-extensions/stock-market/
├─ package.json          # name/version、exports(./client,./locale/*.json,./icon)、dsh.bundle.patch、dsh.client、files
├─ cordis.patch.yml      # - insert: [{ id: stock-market, name: dsh-stock-market, config: {...} }]
├─ index.js              # export apply(ctx, config)；export const Config
├─ lib/
│  ├─ market.js          # marketType ↔ 东财市场号、secid 组装、canonical 归一
│  ├─ eastmoney.js       # URL 构造、fetch、JSON 容错
│  ├─ quote.js           # ulist 响应解析、排序、涨跌样式标记
│  ├─ session.js         # 交易时段（Asia/Shanghai）
│  ├─ watchlist-store.js # 读写 + 原子替换 + 版本迁移
│  ├─ transfer.js        # v1 交换格式（移植 chrome shared/transfer.js）
│  ├─ routes.js          # POST /plugins/stock-market/rpc
│  └─ tools.js           # stock_quote / stock_watchlist
├─ src/client/*.tsx      # Panel / Row / Settings / 悬停详情卡
├─ client.js             # 构建产物（esbuild，CJS 工厂，外部 react）
├─ locale/{zh,en}.json   # meta.title / meta.description / meta.detail
├─ docs/DETAIL.md        # Plugins 详情页
├─ icon.svg
└─ tests/                # node:test：解析、时段、交换格式、store
```

构建：`pnpm build` → esbuild 把 `src/client/*.tsx` 打成单文件 CJS，注入 `window.__ModuleLoader__.load({ id, factory })`（与 dsh-doc 模板同形），`react` 不作为外部包安装，从浏览器模块表取。若不想引构建链，可退化到模板的手写 CJS（代价是 JSX 与图表代码要手写 `h()`）。

## 6. 契约

- 标签类型：`ctx.sidebarRightTabs.register({ id: 'dsh-stock-market', kind: 'stock-market', title, guide: [{ id, title, description, icon }], multiple: false })`；面板按 `key = id` 注册，`ctx.sidebarRight.openTab('stock-market')` 打开。
- 路由：`webServer.register({ kind: 'exact', path: '/plugins/stock-market/rpc', handler })`，`POST { method, params }` → `{ ok, value }`；方法：`state | quotes | resolve | add | remove | reorder | setOptions | import | export | chart`。鉴权沿用内置浏览器同款 `connection.authorizeIndex`。
- 工具：
  - `stock_quote`：`{ codes?: string[], market?: 'CN'|'HK'|'US'|'PM' }`，省略即读自选；每条结果带 `name/quoteId/unit/time`，未解析的代码进 `unresolved`；`market` 用于消歧（如「平安」限定 CN）。
  - `stock_watchlist`：`{ action: 'list'|'add'|'remove', code?, quoteId?, market? }`；`add` 命中多条时返回 `candidates` 并要求用 `quoteId` 指定，不替用户选。
  - 解析规则：中文名/拼音/纯字母代码走 suggest，纯数字代码走本地规则（不联网），suggest 失败退回本地规则；**过滤 `Classify: BK`（板块）**，保留指数（`Index`）与 ETF（`Fund`）。
- 限频与容错：报价缓存交易时段 5s、非交易时段 60s；同批并发合并为一次上游；失败保留旧快照并带 `error`（工具不返回空数组）；连续失败 5s→10s→30s→60s 退避，恢复重置；面板不可见即停轮询。
- `Config`（用户可在 `cordis.patch.yml` 改）：`quoteBase`、`suggestToken`、`refreshSeconds`（默认 15）、`maxItems`（默认 20）。用户态（自选、排序、显示列）落插件 JSON，不进 profile patch。

## 7. 分期与验收

| 阶段 | 内容 | 验收 | 估时 |
|---|---|---|---|
| P0 骨架 | 包、patch、locale、图标、空面板、`install_bundle` | Plugins 页出现条目与详情；右栏能开出空「行情」页；无报错 | 0.5 人日 |
| P1 行情 | 四市场批量、红涨绿跌、交易时段刷新、搜索添加、删除/排序、设置页 | 面板显示真实价格并按时刷新；添加 `600519`/`腾讯`/`XAU` 均成功 | 1.5 人日 |
| P2 工具 + 互导 | `stock_quote`/`stock_watchlist`、v1 导入导出 | 会话里问「茅台现在多少」得到当日真实价；导入 `docs/文档集合/stock-market-watchlist-example.json` 后逐条有价 | 1 人日 |
| P3 打磨 | 详情页、单测、根 README、开发文档 | 冷启动可发现入口；`node --test` 全绿 | 1 人日 |

贵金属「元/克换算开关」从 P3 移除（见 §1.1）；全局面板不做。

MVP = P0 + P1（约 2 人日）。P2 是这套插件相对 IDE 版的核心增量。

## 8. 风险与对策

1. **route 鉴权未知量**：桌面版 `webServer` + `connection.authorizeIndex` 的组合需先做 10 分钟 smoke（起一条 route，用页面 curl 打一次）。若不可用：只读报价改客户端直连东财（`ACAO: *` 已验证），写入走面板内本地文件接口，工具读取同一文件。
2. **slot 注册互相拖累**：内置浏览器源码注释记录过「同一 apply 内一个注册抛错导致侧栏入口与设置页一起消失」。对策：tab 注册、settings 注册各自 `try/catch`，失败只影响自身。
3. **客户端 `require('react')`**：dev 与发布两种形态的差异同样被记录过。对策：工厂自带的 `require` 只认 `react`，与宿主模板一致，不依赖环境全局。
4. **非官方接口**：任务失败保留上次快照并在面板顶部标注时间，不阻塞 UI，不做高频抓取（缓存 5s、非交易时段不轮询）。
5. **行业差异**：东财 `f2` 对指数、ETF、贵金属的单位不同（贵金属为美元/盎司）。不折算元/克；要元/克用 `118.AU9999` / `113.aum` 这两条原生标的。
6. **首次安装 vs 覆盖安装**：新包通常 HMR 即时生效；替换已安装的同名包需重启 DSH 才加载新的客户端模块。

## 9. 与现有四端的关系

- 不改动 `chrome-extensions/`、`openidea-extensions/` 任何代码；只复用其交换格式与交易时段规则。
- 同一代码在不同源口径不同（新浪 `000001` 是上证指数，东财 `0.000001` 是平安银行），所以导入外部 v1 文档时按名称回查一次 secid，代码对得上才采信。
- 新增 `dsh-extensions/stock-market/`，根 `README.md` 目录加第五端；`docs/` 视需要补一份《DSH 插件开发文档》。
- 发布：本地目录经 **Plugins → Add plugin** 或 `plugin_manager install_bundle`；对外分发时再走 npm / 插件市场。

## 10. 实施与验证记录（2026-12-09）

> 0.0.1 优化：管理态（行上出现 ▲▼×）不再弹悬停详情，也不再给行设置 Tab 焦点；普通态保持悬停出 tooltip。
>
> 0.0.1 修复：`ulist.np` 的 `fields` 漏请求 `f5/f6/f7/f15/f16/f17/f18`，东财正常时行内悬停卡只剩时间与单位、其余全 `—`；补上后开高低收/量额/振幅都有值，贵金属在东财可用时也能拿到。
>
> 发布版本号统一定为 **0.0.1**（下面记录里出现的 0.1.x 是本地开发期的临时序号，未对外发布）。

落地在 `dsh-extensions/stock-market/`，无依赖、无构建步骤（`client.js` 直接以 module loader 工厂发布）。与方案的两处偏离：

| 方案 | 实际 | 原因 |
|---|---|---|
| esbuild 打 TSX | 手写 `client.js` + `lib/*.js` | 本包以本地目录链接安装，宿主包的 `import` 从 realpath 解析不保证可用；工具定义改用 `ctx.tools.register()` 接受的纯对象（原始 JSON Schema），整个插件零外部 import |
| 仅东财 | 东财主源 + 新浪兜底 | 实测东财在密集请求后直接断连（`Empty reply from server`），新浪 `hq.sinajs.cn` 仍可用；GBK 在宿主侧 `TextDecoder` 解码，只用于补报价 |
| 分时走 `push2his` | 改 `push2` | `push2his` 间歇断连，`push2` 同时提供 `trends2`（实测 241 点） |
| CN 代码按前缀判交易所 | 按 secid 市场号判 | `000001` 在东财 `1.000001` 是上证指数、`0.000001` 是平安银行；按代码首位的规则会把指数映射成深市股票 |

已验证：

- 安装：`plugin_manager install_bundle` → `application: applied`，行 `include:stock-market` `fiberPhase: active`。
- 路由：`POST /dsh-stock-market/rpc` `state` / `quotes` / `resolve` 均返回 `ok: true`；自选四只报价 上证指数 3635.07 −0.12%、贵州茅台 1523.00 +1.40%、腾讯控股 348.20 −0.34%、伦敦金 3762.05 +0.09%。
- 兜底链路：东财失败后新浪补齐，价格与东财快照一致（茅台 1523）；A 股指数经 secid 修正为 `sh000001`（不再显示成平安银行 12.08）。
- 工具：子代理实测 `stock_quote` 存在且可调用，`codes: ["600519","腾讯"]` 返回两行真实报价，无参调用返回 4 行自选。
- 悬停详情（0.1.1，0.1.2 微调入口与布局）：东财 `f17/f15/f16/f18/f5/f6/f7` 与新浪各市场字段拼成 `detail`；实测上证指数 开 3630.07 高 3644.24 低 3613.72 昨收 3639.59 振幅 0.84%、茅台 振幅 1.76%、腾讯 振幅 1.66%，贵金属只给昨收（外盘日高/日低字段位置不稳，留空不猜）。`tests/host-e2e.test.js` 以便携假上下文启动 Host 半，跑通路由 + 真实网络 + 工具渲染。
- 单测：`node --test tests/*.test.js` 37 项全绿（解析、时段、交换格式、缓存合并、退避、兜底与交易所映射，外加客户端 module loader / 槽位 / 组件的桩渲染）。

未验证：右栏面板、设置页、会话头按钮的实际渲染（GUI 根路径 401，需要 `dsh web` 打印的带 token URL，浏览器无法驱动；客户端模块只做了语法检查与 slot 契约比对）；图标在浅/深色下的观感（vision 后端本回合限流）。0.1.3 会话头「行情」按钮加悬停预览（自选列表 ≤10 条 + 剩余条数，复用 10 秒缓存），面板收起时也能扫一眼。
0.1.2 按反馈调整界面：去掉右栏目录页的「打开行情」卡片（入口只留会话头按钮）、去掉底部分时图、导入导出按钮移到搜索框下面。建议人工看一眼：Plugins 页「股市行情」一行 → 会话头「行情」→ 设置 › 股市行情。
