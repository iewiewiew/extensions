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

产物：`iewiewiew.stock-market-0.0.1.oiplugin`（当前 266 KiB，`signed by iewiewiew`），SHA-256：

```bash
shasum -a 256 iewiewiew.stock-market-0.0.1.oiplugin
# b78e9e33ce1e88134264693f59766d9889125f3096df4424ace9a2caa5f3a4cc（0.0.1）
```

安装：**Settings › Plugins › ⚙ › Install Plugin from Disk** 选择 `.oiplugin`，然后允许同样的能力。

- 升级：改 `plugin.toml` 的 `version` 与 `change-notes` 后重新 `pack`；用同一把私钥签名，用户不会被要求重新确认签名者。
- 换机：拷贝源码目录后 `link`，或携带 `.oiplugin` 与私钥重签。
- 本地分发的包没有自动更新；上架市场后由 IDE 每日检查更新（见下一节）。



## 发布到插件市场

市场（Settings › Plugins › Available）的内容来自中央 registry 仓库 [`l0ng-ai/openidea-plugins`](https://github.com/l0ng-ai/openidea-plugins)：它只登记“谁发布了什么版本、包在哪、SHA-256 是多少”，包本身放在你自己的 GitHub Release 里。

### 前提

| 条件 | 本仓库现状 |
|---|---|
| 源码仓库公开、带开源许可 | 需要把 `iewiewiew/extensions` 设为 public；MIT LICENSE 已放在仓库根与插件目录 |
| 包由公开源码构建 | `openidea-plugin pack` 直接产物，未手改包内文件 |
| README 说明每个 `net:` / 高危能力用途 | 插件 README 的「为什么需要这些能力」 |
| 清单可上架 | `homepage` 指向公开仓库；`engines.openidea` 收窄到组件实际 API（`^1.18`）；版本为三段 semver |
| 发布者身份 | 插件 id 前缀 `iewiewiew`；私钥 `~/secrets/iewiewiew.key` 只留本机 |

首次发布是**新发布者 + 新插件**双审：维护者会看源码、能力申请与包内容。

### 一、每次发版的检查清单

```bash
cd openidea-extensions/stock-market
cargo test
openidea-plugin build          # 内含 check，必须 ok
openidea-plugin pack . --key ~/secrets/iewiewiew.key --publisher iewiewiew
shasum -a 256 iewiewiew.stock-market-<version>.oiplugin
```

- `plugin.toml`：`version` 递增、`change-notes` 写清新能力（新增能力会触发用户重新授权）
- `homepage` 指向公开仓库；`engines.openidea` 不要低于组件实际 API
- 包体积控制在 600 KiB 以内（当前 wasm ~495 KiB，包 ~266 KiB）

### 二、发 GitHub Release（包必须从这里下载）

```bash
gh auth login                 # 首次；或 export GH_TOKEN=<有 repo 权限的 PAT>
cd ~/workspace/my-project/extensions
gh release create v0.0.1 openidea-extensions/stock-market/iewiewiew.stock-market-0.0.1.oiplugin \
  --target master --title "股市行情 0.0.1" \
  --notes "首个公开版本：行情窗、状态栏、分时/K 线、贵金属换算、四市场自选互导。"
```

发布后先确认资产可匿名下载（registry CI 会直接 GET 它）：

```bash
curl -sI https://github.com/iewiewiew/extensions/releases/download/v0.0.1/iewiewiew.stock-market-0.0.1.oiplugin | head -1
# 期望 HTTP/2 302 或 200；404 说明仓库还私有或资产名不对
```

### 三、注册发布者（仅首次）

在 registry 仓库新增 `publishers/iewiewiew.toml`：

```toml
name = "iewiewiew"
owners = ["iewiewiew"]                  # 允许修改这些条目的 GitHub 账号
keys = ["MxiI14nJEZZR6TyYLmB6dilfQ2KztDm6lYcC1l44Ghw="]   # keygen 打印的公钥
revoked-keys = []
```

公钥来自 `openidea-plugin keygen ~/secrets/iewiewiew.key` 的输出；私钥永远不进仓库、不进 CI。

### 四、登记插件版本

新增 `plugins/iewiewiew.stock-market.toml`：

```toml
repository = "https://github.com/iewiewiew/extensions"

[[versions]]
version = "0.0.1"
package = "https://github.com/iewiewiew/extensions/releases/download/v0.0.1/iewiewiew.stock-market-0.0.1.oiplugin"
sha256 = "b78e9e33ce1e88134264693f59766d9889125f3096df4424ace9a2caa5f3a4cc"
```

- 版本号必须三段 semver（`0.6.0.1` 这类会被 CI 拒）
- 以后的版本**追加**新的 `[[versions]]`，保留旧的：不同 IDE 版本会挑能加载的最新版
- 索引只保留每个 API 需求的最新一版；不再需要的旧表可以删
- 可选 `suggest = ["pom.xml", …]`（最多 8 个项目文件），市场会在匹配项目里推荐该插件

### 五、向 registry 提 PR

```bash
gh repo fork l0ng-ai/openidea-plugins --clone=true
cd openidea-plugins
git checkout -b add-iewiewiew-stock-market
mkdir -p publishers plugins
cp /tmp/openidea-registry-pr/publishers/iewiewiew.toml publishers/
cp /tmp/openidea-registry-pr/plugins/iewiewiew.stock-market.toml plugins/
git add publishers/iewiewiew.toml plugins/iewiewiew.stock-market.toml
git commit -m "Add publisher iewiewiew and plugin iewiewiew.stock-market 0.0.1"
git push -u origin add-iewiewiew-stock-market
gh pr create --repo l0ng-ai/openidea-plugins --base main \
  --title "Add iewiewiew.stock-market 0.0.1" \
  --body-file /tmp/openidea-registry-pr/PR_BODY.md
```

PR 描述里写清：插件做什么、每个 `net:` 为什么需要、与已有 `absolutelyzero.stock-ticker` 的差异（四市场、与三端自选互通、状态栏、K 线）。

### 六、CI 会检查什么

- 下载 `package` 并校验 `sha256`
- 用**最新 OpenIDEA release** 跑 `openidea-plugin check`（manifest、贡献点、组件导出、`engines`）
- 用 `publishers/iewiewiew.toml` 的公钥验证包签名，并检查 id 前缀与发布者一致
- 源码仓库公开、许可证、包内无混淆/压缩代码
- 合并后生成 `index.json`，**一小时内**同步到市场

### 七、合并之后

- 用户在 Settings › Plugins › Available 搜索安装；IDE 每日检查更新，`Update All` 升级
- 更新不索取新能力时沿用原有授权；新增能力会显示 **Needs permission**，需再次允许
- 插件详情里的仓库链接就是 manifest 的 `homepage`

### 八、维护规则

| 规则 | 说明 |
|---|---|
| 每日回归 | CI 每天用最新 IDE 校验所有插件；失败会开 issue |
| 30 天期限 | 报出的问题 30 天内没有修复版本就下架（已安装的仍可用） |
| 密钥轮换 | 新钥先加入 `keys`，用 `openidea-plugin endorse` 让旧钥背书，用户升级不换签名者 |
| 密钥丢失/被盗 | 申请吊销（`revoked-keys` / `revoked.toml`），用户需重新确认新密钥 |
| 安全/恶意问题 | 维护者可吊销版本，安装过的会被禁用 |

### 常见失败对照

| 现象 | 原因 |
|---|---|
| CI 下载资产 404 | 仓库还是私有，或 Release 资产名/标签拼错 |
| sha256 不匹配 | 资产被替换过，或 `plugins/*.toml` 里填的是旧包哈希 |
| `engines` 校验失败 | manifest 的 API 要求与组件实际 API 不一致（收窄到 `^1.18` 这类） |
| 版本被拒 | 用了两段或四段版本号，必须 `x.y.z` |
| 签名校验失败 | 包不是用 `publishers` 里那把公钥对应的私钥签的，或 id 前缀不是发布者 |
| 审核要求补充 | README 没逐项解释 `net:` / 高危能力，或与已有插件重叠说明不足 |

### 本插件当前状态（0.0.1）

- 发布者 `iewiewiew`，插件 `iewiewiew.stock-market`，包 `iewiewiew.stock-market-0.0.1.oiplugin`
- SHA-256：`b78e9e33ce1e88134264693f59766d9889125f3096df4424ace9a2caa5f3a4cc`
- 源码已推送到 `iewiewiew/extensions` 的 `master`；**仓库公开 + Release + registry PR** 三步完成前不会出现在市场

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

首次打开会写入四只示例（上证指数 / 大盘金价（沪金99，元/克） / 招商银行 / 国际金价（伦敦金））；旧版本的示例组合会在升级时自动替换。贵金属默认按元/克显示，切回原币看美元/盎司。导入时跳过示例，直接写入文件内容。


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
