# 股市行情（DeepSeek Harness 插件）

从 DSH 输入框底部工具栏左侧打开「股票」：A 股、港股、美股与贵金属自选，红涨绿跌、交易时段自动刷新、悬停看当日开高低收；自选股 JSON 与 Chrome / VSCode / IDEA / OpenIDEA 四端互导。同一份自选同时喂给 Agent 的 `stock_quote` 与 `stock_watchlist` 工具。

## 功能

| 功能 | 说明 |
|---|---|
| 行情弹窗 | 悬停图标预览全部自选，点击打开行情弹窗，直接添加、排序、删除或导入导出 |
| 四市场 | A 股、港股、美股、贵金属（`122.XAU` / `122.XAG` 等现货），一次批量请求 |
| 自动刷新 | 按自选里的交易时段决定（A 股 9:15–11:30 / 13:00–15:00，港股 9:30–12:00 / 13:00–16:00，美股 21:30–04:00 夏令、贵金属 24h），北京时间为准；面板不可见即停 |
| 悬停详情 | 鼠标移到任意行显示今开、最高、最低、昨收、振幅、成交额/成交量与行情时间；缺字段显 `—`；鼠标停留约 350 毫秒显示详情，移到操作按钮时收起 |
| 搜索添加 | 代码 / 中文名 / 拼音；命中多条时给候选，不盲选 |
| 删除与排序 | 行内 ▲▼ 与 ×，顺序落库 |
| 导入导出 | `stock-market-watchlist` v1，与四端互通；导入按文件**整份替换**（不合并），上限 20 条 |
| Agent 工具 | `stock_quote`（省略代码则读自选）、`stock_watchlist`（list/add/remove） |
| 设置页 | Settings › 股市行情：刷新间隔、默认市场 |

## 安装

插件是本地 bundle 目录，两种装法等价：

1. 会话里让 Agent 执行 `plugin_manager` 的 `install_bundle`，目标为 `dsh-extensions/stock-market` 绝对路径；
2. 或在 Web 侧栏 **Plugins → Add plugin** 里选这个目录。

装完看 **Plugins** 页应出现「股市行情」一行（图标 + 详情页来自 `icon.svg` 与 `docs/DETAIL.md`）；悬停输入框底部的折线图标预览全部自选，点击打开行情弹窗。

## 数据与权限

- 行情：东方财富公开接口 `push2.eastmoney.com`（批量报价）、`searchapi.eastmoney.com`（搜索）。均为 UTF-8 JSON，无 API Key、无 Referer、无 GBK 解码。
- 接口非官方承诺。失败时保留上次快照并标注时间（面板顶部），工具返回 `error` 字段而不是空数组。
- 自选与刷新间隔存 `$DSH_HOME/stock-market/watchlist.json`（tmp + rename 原子写，0600），不写 profile 的 `cordis.patch.yml`。
- 贵金属按原币（美元/盎司）显示，**不做元/克折算**：想要元/克直接加 `黄金9999`（`118.AU9999`）或 `沪金主连`（`113.aum`），那是交易所原生报价，折算值只能是参考。

## 配置

`cordis.patch.yml` 中本插件的行：

| 键 | 默认 | 说明 |
|---|---|---|
| `maxItems` | 20 | 自选上限（硬上限 50） |
| `quoteBase` | `https://push2.eastmoney.com` | 报价端点覆盖 |
| `suggestBase` | `https://searchapi.eastmoney.com` | 搜索端点覆盖 |
| `suggestToken` | 内置 token | 搜索 token 覆盖 |
| `watchlistPath` | `$DSH_HOME/stock-market/watchlist.json` | 自选文档路径覆盖 |

刷新间隔与默认市场属于用户态，在设置页里改，落在上面那份 JSON 的 `options` 里。

## 结构

```
dsh-extensions/stock-market/
├─ package.json          # dsh.bundle.patch + dsh.client（无依赖、无构建）
├─ cordis.patch.yml      # Host 行与端点配置
├─ index.js              # apply：行情服务 / 自选存储 / RPC 路由 / 工具
├─ lib/                  # market, session, quote, eastmoney, resolver, quote-service,
│                        # watchlist-store, transfer, api, http, tools
├─ client.js             # 输入框底部工具栏左侧 + 行情弹窗 + 设置页（module loader 工厂体）
├─ locale/{zh,en}.json   # Plugins 页标题/描述/详情路径
├─ docs/DETAIL.md        # Plugins 详情页
├─ icon.svg
└─ tests/                # node --test：解析、时段、交换格式、缓存与合并
```

## 开发

```sh
cd dsh-extensions/stock-market
node --test tests/*.test.js
```

## 发布

收录到 awesome-dsh-plugin 与发 npm 的待提交材料在 `release/`：条目 YAML 草稿、截图规范、`package.json` 元数据现状与已知坑。见 [release/README.md](release/README.md)。

无构建步骤：`client.js` 直接以 `window.__ModuleLoader__.load({ id, factory })` 形式发布，React 从宿主模块表取。改动 Host 侧文件后，插件行重载即生效；改动 `client.js` 后刷新页面。替换已安装的同名包需要重启 DSH 才会加载新的模块代。
