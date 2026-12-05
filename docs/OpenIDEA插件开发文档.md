## 环境准备

OpenIDEA 是 Rust 重写的 IDE，插件是编译到 `wasm32-wasip2` 的 WebAssembly 组件，由 IDE 沙箱加载并按能力（capability）授权。

- IDE：OpenIDEA 0.1.55（本机 `/Applications/OpenIDEA.app`），对应插件 API **1.18**
- Rust：stable（`rustup` 安装），目标 `wasm32-wasip2`
- 插件工具：`openidea-plugin`（用于构建、校验、链接、打包）

```bash
rustup target add wasm32-wasip2
cargo install --locked --git https://github.com/l0ng-ai/openidea --tag v0.1.55 ide-host --bin openidea-plugin
openidea-plugin --version   # openidea-plugin 0.1.55 (plugin API 1.18.0)
```


## 项目运行

在插件目录执行，IDE 保持运行：

```bash
cd openidea-extensions/stock-market
openidea-plugin link        # 把目录写进 IDE 的 links.json
openidea-plugin links       # 确认已链接
```

1. 打开 **Settings › Plugins**，找到「股市行情」，状态应为 *Needs permission*
2. 点 **Review Permissions… → Allow**（勾选 `hq.sinajs.cn`、`suggest3.sinajs.cn`、`push2his.eastmoney.com` 三个可选网络能力）
3. Find Action 执行 **行情：打开行情窗**，或点右侧边栏「行情」标签

改代码后的循环：

```bash
cargo test                  # 单元/契约 + mock host 页面协议测试
openidea-plugin build       # 编译 wasm → dist/plugin.wasm，并跑 check
```

链接的插件会在目录文件变化后自动重载；wasm 热替换偶尔失败时，在插件详情点 **Reload from disk**（或 Find Action *Reload Plugins*）。


## 构建与校验

```bash
openidea-plugin check       # 校验 manifest、页面目录、图标与组件导出
openidea-plugin build       # 等价于 cargo build --release --target wasm32-wasip2 + check
openidea-plugin build --debug
```

`check` 的期望输出：

```text
iewiewiew.stock-market 0.0.1 — 股市行情
  code: dist/plugin.wasm (…, plugin API 1.18)
  contributes 6 × commands / 1 × settings / 1 × statusBar / 1 × views
  capability storage (required, Low risk)
  capability net:hq.sinajs.cn (optional, Medium risk)
  capability net:push2his.eastmoney.com (optional, Medium risk)
  capability net:suggest3.sinajs.cn (optional, Medium risk)
ok
```

体积预算 **600 KiB**：当前 ~494 KiB，`encoding_rs` 的 GBK 解码表约 250 KiB，是主要开销；再加功能前先量体积。


## 打包与安装

本地私钥只保留在这台机器上，不提交仓库：

```bash
openidea-plugin keygen ~/secrets/iewiewiew.key      # 只执行一次，已存在会拒绝覆盖
openidea-plugin pack . --key ~/secrets/iewiewiew.key --publisher iewiewiew
```

产物：`iewiewiew.stock-market-0.0.1.oiplugin`（当前 263 KiB，`signed by iewiewiew`），SHA-256：

```bash
shasum -a 256 iewiewiew.stock-market-0.0.1.oiplugin
# 5aa3135281bcce0e7df6bb396e570394f4d6886933ab0e153840e4599fe022f1（0.0.1）
```

安装：**Settings › Plugins › ⚙ › Install Plugin from Disk** 选择 `.oiplugin`，然后允许同样的能力。

- 升级：改 `plugin.toml` 的 `version` 与 `change-notes` 后重新 `pack`；用同一把私钥签名，用户不会被要求重新确认签名者。
- 换机：拷贝源码目录后 `link`，或携带 `.oiplugin` 与私钥重签。
- 本插件不入市场，因此没有自动更新；`Settings › Plugins` 里的更新提示对它不生效。


## 项目目录与代码结构

```text
openidea-extensions/stock-market/
├── plugin.toml                 # 清单：6 命令、行情窗、状态栏、设置页、能力
├── Cargo.toml                  # cdylib + rlib → wasm32-wasip2；opt-level=z、LTO、panic=abort
├── rust-toolchain.toml         # stable + wasm32-wasip2
├── settings/general.json       # 设置页 schema（刷新间隔/自动刷新/默认市场/状态栏标的）
├── icon.svg / icon_dark.svg    # 插件图标（浅/深主题）
├── view.svg                    # 侧边栏视图图标
├── src/
│   ├── lib.rs                  # 命令分发、页面消息协议、快照推送、状态栏、取数
│   ├── market.rs               # 市场类型、代码规范化、新浪代码、东财 secid
│   ├── sina.rs                 # 报价/搜索 URL、GBK 解码、响应切分
│   ├── quote.rs                # 四市场报价解析（含指数布局）、USDCNY
│   ├── session.rs              # 北京时间、交易时段、ISO 时间戳
│   ├── format.rs               # 价格/涨跌/箭头/时间/状态栏短名
│   ├── store.rs                # watch.v1（自选）、cache.v1（快照）
│   ├── transfer.rs             # stock-market-watchlist v1 导入导出
│   └── chart.rs                # 东财分时/K 线解析
├── web/                        # 行情窗页面（相对路径，无外部资源）
│   ├── index.html
│   ├── app.js                  # 表格、搜索、拖拽、定时刷新、SVG 图表、单位切换
│   └── style.css               # 使用 --openidea-* 主题变量
└── tests/
    ├── fixtures/               # 真实 GBK 报价、搜索、分时、K 线、自选股样本
    ├── refresh.rs              # mock host：刷新链路
    └── pages.rs                # mock host：页面协议（快照/搜索/增删/排序/导入导出/图表）
```

关键约束（写代码前必须知道）：

- 命令、事件、视图回调有 **5 秒**预算；长任务用 `host::begin_task` 延长（图表请求已加）。
- `on-schedule` 最短 60 秒且只投给**空闲**插件，所以自动刷新计时器放在 WebView 页面里。
- 实例闲置 5 分钟被回收，跨重启状态只能放 `host::storage`。
- WebView 页面无网络、无 IDE API，只能 `openidea.postMessage` ↔ `host::post_view_message`。


## 数据与接口

| 接口 | 用途 | 协议 |
|---|---|---|
| `https://hq.sinajs.cn/list=` | 实时报价（A/港/美/贵金属）、`USDCNY` | GBK 文本，需 `Referer: https://finance.sina.com.cn/` |
| `https://suggest3.sinajs.cn/suggest/type=11,22,25,31&key=` | 代码/中文名搜索 | GBK 文本，同上 Referer |
| `https://push2his.eastmoney.com/api/qt/stock/trends2/get` | 分时 | UTF-8 JSON，无需 Referer |
| `https://push2his.eastmoney.com/api/qt/stock/kline/get` | 日/周/月 K | UTF-8 JSON |

自查命令：

```bash
curl -sS -H 'Referer: https://finance.sina.com.cn/' 'https://hq.sinajs.cn/list=sh600519,hk00700,gb_aapl,hf_XAU,USDCNY' | iconv -f gbk -t utf-8
curl -sS 'https://push2his.eastmoney.com/api/qt/stock/trends2/get?secid=1.600519&fields2=f51,f52,f53,f54,f55,f56,f57,f58&ndays=1'
```

降级约定：任一 `net:` 被拒 → 报价/图表为空但自选列表、导入导出、排序都可用；接口失败保留上次缓存并提示，不清空自选。


## 存储

| Key | 内容 |
|---|---|
| `watch.v1` | `{"version":1,"items":[{"market","symbol","name","label?"}]}` |
| `cache.v1` | `{"fetchedAt","usdCny","quotes":[…]}` |

首次打开会写入三只示例（上证指数 / 大盘金价 / 招商银行）；旧版本的示例组合会在升级时自动替换。导入时跳过示例，直接写入文件内容。


## 排错

| 现象 | 处理 |
|---|---|
| Settings 里看不到插件 | `openidea-plugin link` 是否成功；改文件后点 **Reload Plugins** |
| 状态 *Needs permission* | 点 **Review Permissions… → Allow** |
| 插件详情显示 Failed | 点 **Restart**；仍失败看 `~/Library/Logs/ai.l0ng.openidea/openidea.<date>.log` |
| 页面空白 | 插件详情 **Reload from disk**；确认 `web/` 下三个文件都在 |
| 行情为空、提示 HTTP 403 | 新浪要求 Referer，检查请求头是否带；接口变化时用上面的 curl 自查 |
| 图表提示授权 | 允许 `net:push2his.eastmoney.com` |
| 状态栏没有数字 | 跑一次「行情：刷新」，或打开行情窗触发 `ready` |
| 体积超预算 | 先看 `dist/plugin.wasm` 大小；GBK 表是主要项 |

日志目录：`~/Library/Logs/ai.l0ng.openidea/`；插件数据目录：`~/Library/Application Support/ai.l0ng.openidea/plugins/`。
