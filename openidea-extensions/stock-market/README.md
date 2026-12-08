# 股市行情（OpenIDEA 插件）

在 OpenIDEA 里盯盘：右侧「行情」工具窗展示 A 股、港股、美股与贵金属自选，底部状态栏显示首条自选摘要；自选股 JSON 与 Chrome / VSCode / IDEA 三端互导。

> 版本 0.0.2，需要 OpenIDEA 0.1.55+（插件 API 1.18）。

## 功能

| 功能 | 说明 | 状态 |
|---|---|---|
| 行情表 | 名称/代码合并一列 + 现价、涨跌幅、涨跌额；涨红跌绿、平盘用默认色（`▲▼` 文本辅助） | ✅ |
| 悬停详情 | 鼠标移入任意行显示最高、最低、昨收、今开与行情时间；贵金属按当前单位换算 | ✅ |
| 定时刷新 | 页面计时器按设置间隔（默认 15s，5–300s），仅交易时段跑；贵金属 24h | ✅ |
| 搜索添加 | 代码 / 中文名 / 拼音；新浪 suggest，人不在时退回代码直填 | ✅ |
| 删除与排序 | 选中删除；拖拽调整顺序并落库（按列排序只是临时视图） | ✅ |
| 状态栏 | `贵州 1506.40 ▲+1.44%`，点击打开行情窗 | ✅ |
| 导入导出 | `stock-market-watchlist` v1，兼容 Chrome 旧版 `code` 字段 | ✅ |
| 四市场 | A 股、港股、美股、贵金属（`hf_XAU` 等大写纠正） | ✅ |
| 分时 / K 线 | 选中行下方显示分时、日K、周K、月K；悬停查看点位 | ✅ |
| 贵金属换算 | 美元/盎司 ⇄ 元/克（新浪 USDCNY 实时汇率，默认按元/克显示，可一键切回原币） | ✅ |

![](static/image/stock-market.png)

底部不支持换行和颜色，只能宿主 OpenIDEA 调整

![](static/image/stock-market2.png)

## 使用

1. 右侧边栏「行情」标签，或 Find Action 执行 **行情：打开行情窗**；
2. 首次打开内置四只示例：上证指数、大盘金价（沪金99，元/克）、招商银行、国际金价（伦敦金，默认折算成元/克显示），可直接删改为自己的自选；
3. 搜索框输入 `600519`、`茅台`、`gzmt`、`00700`、`AAPL`、`XAU` 后点搜索，结果点一下即加入；
4. 双击任意行在浏览器打开新浪行情页；贵金属没有详情页，会提示；
6. 工具栏「导入 / 导出」读写 JSON，文件格式与三端一致；
7. 刷新间隔、自动刷新开关、默认市场、状态栏标的在 **Settings › Plugins › 股市行情** 里改。

## 数据与权限

- 数据来自新浪财经公开页面接口：`hq.sinajs.cn`（批量报价，GBK）、`suggest3.sinajs.cn`（搜索，GBK）。
- 请求带 `Referer: https://finance.sina.com.cn/`，这是该接口对网页的正常要求；接口非官方承诺，失败时保留上次快照并提示。
- 图表数据来自东方财富公开接口 `push2his.eastmoney.com`（UTF-8 JSON，无需 Referer）。
- 能力：`storage`（自选与缓存）、`net:hq.sinajs.cn`、`net:suggest3.sinajs.cn`、`net:push2his.eastmoney.com`（后三个均可选）。任一网络能力被拒时只降级为「无行情 / 无图表」，列表与导入导出仍可用。

### 为什么需要这些能力

| 能力 | 用途 | 拒绝后 |
|---|---|---|
| `storage` | 保存自选列表与上次行情快照，重启后仍在 | 无法安装/运行（必需项） |
| `net:hq.sinajs.cn` | 批量拉取自选报价（A/港/美/贵金属）与 USDCNY 汇率；新浪要求 `Referer: https://finance.sina.com.cn/`，详见下方「数据与权限」 | 无报价，仍可管理自选 |
| `net:suggest3.sinajs.cn` | 按代码/中文名/拼音搜索标的 | 只能手动输入完整代码 |
| `net:push2his.eastmoney.com` | 分时与日/周/月 K 线数据 | 无图表，报价正常 |

版本要求：`engines.openidea = "^1.18"`，需要 OpenIDEA **0.1.55 或更新**（插件 API 1.18）；更旧的 IDE 会拒绝加载。

## 开发

```sh
# 依赖：Rust stable + wasm32-wasip2 + openidea-plugin（v0.1.55）
rustup target add wasm32-wasip2
cargo install --locked --git https://github.com/l0ng-ai/openidea --tag v0.1.55 ide-host --bin openidea-plugin

cd openidea-extensions/stock-market
cargo test            # 46 单元/契约 + 10 页面协议（含图表）+ 3 刷新链路（mock host）
openidea-plugin build # 构建 wasm 并校验包（当前 ~493 KiB）
openidea-plugin link  # 链接到本机 IDE
```

体积预算 600 KiB：`encoding_rs` 的 GBK 解码表占大头（约 250 KiB），新增功能前先量体积。

## 结构

```
openidea-extensions/stock-market/
├─ plugin.toml            # 6 命令 / 行情窗 / 状态栏 / 设置 / 能力
├─ Cargo.toml             # cdylib → wasm32-wasip2，opt-level=z
├─ settings/general.json  # 刷新间隔、自动刷新、默认市场、状态栏标的
├─ src/
│  ├─ lib.rs              # 命令、页面消息协议、状态栏、取数
│  ├─ market.rs           # 市场类型与代码映射
│  ├─ sina.rs             # URL / GBK / 响应切分 / suggest
│  ├─ quote.rs            # 四市场报价解析
│  ├─ session.rs          # 北京时间与交易时段
│  ├─ format.rs           # 价格、涨跌、时间格式化
│  ├─ store.rs            # watch.v1 / cache.v1
│  ├─ chart.rs            # 东财分时/K 线解析
│  └─ transfer.rs         # 导入导出
├─ web/                   # 行情窗页面（index.html / app.js / style.css）
└─ tests/                 # fixtures + mock host 集成测试
```
