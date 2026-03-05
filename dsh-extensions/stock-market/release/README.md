# 发布到插件市场（待提交）

目录：`dsh-extensions/stock-market`。本地材料已齐，**尚未 commit / push / 建 release / 提 PR**。

## 提交到 awesome-dsh-plugin

只加一个文件：`data/plugins/iewiewiew__extensions--dsh-extensions-stock-market.yml`，内容就是本目录的 `awesome-dsh-plugin.yml`：

```yaml
url: https://github.com/iewiewiew/extensions/tree/master/dsh-extensions/stock-market
name: iewiewiew/extensions#stock-market
category: tools
icon: https://raw.githubusercontent.com/iewiewiew/extensions/master/dsh-extensions/stock-market/assets/icon-180.png
tarball: https://github.com/iewiewiew/extensions/releases/download/stock-market-v0.0.1/dsh-stock-market-0.0.1.tgz
description:
  en: Stock watchlist for A-shares, Hong Kong, US and precious metals in the right sidebar, with hover quotes and agent tools.
  zh: 右侧栏盯 A 股、港股、美股与贵金属自选，悬停看报价，并提供 Agent 工具。
```

## 顺序

1. 提交并推送本地改动（当前 git：`D packages/stock-market/…` + `?? dsh-extensions/`）：
   ```sh
   git add -A && git commit -m "stock-market: move to dsh-extensions, market assets" && git push
   ```
2. 建 Release 并上传 tarball（`tarball` 必须先可下载，否则市场详情页会 404）：
   ```sh
   cd dsh-extensions/stock-market && pnpm pack --pack-destination /tmp/sm
   gh release create stock-market-v0.0.1 /tmp/sm/dsh-stock-market-0.0.1.tgz --title "stock-market v0.0.1"
   ```
3. 仓库加 `dsh-plugin` topic（GitHub 设置）；仓库需公开，CI 要读 `package.json`。
4. Fork `awesome-dsh-plugin/awesome-dsh-plugin` → 新增上面那一个 YAML → 提 PR（一个 PR 最多 3 条，只改自己的条目）。
5. 合并后市场自动重建，详情页使用本仓库的 `screenshots.json` 与描述。

## 截图

- 已放入 `assets/screenshot-1.png`（530×456，自选列表真实截图），`screenshots.json` 已声明：
  ```json
  ["assets/screenshot-1.png"]
  ```
- 想补悬停详情那一张：放 `assets/screenshot-2.png`，把 `screenshots.json` 改成两张即可（改自己仓库就生效，不用再来提 PR）。
- 规则：1–8 张、相对路径不得以 `/` 开头或含 `..`、绝对 URL 必须是 GitHub 托管的 https；不声明时市场会从 README 抽图。

## 校验要点（CI 与人工）

- `dsh.bundle` 在 `dsh-extensions/stock-market/package.json`；条目 URL 指向该目录即可通过（gate 只读该目录的 `package.json`，目录名不限）。
- `description.en` 单行、句号结尾、无营销词；内容会被对着代码核实。
- 仓库创建满 1 天（`iewiewiew/extensions` 早已满足）。

## 可选：发 npm

`package.json` 保持 `private: true` 以防误发；要发 npm 时删掉 `private`，然后 `npm publish`，并用 registry 的 `dist-tags.latest` 与 `dist.tarball` 确认真的可装。
