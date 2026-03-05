# 发布准备（awesome-dsh-plugin 收录 / npm）

已按**路线 B**（保留在 `iewiewiew/extensions` monorepo，插件目录为 `dsh-extensions/stock-market`，与 `chrome-extensions`、`vscode-extensions`、`idea-extensions`、`openidea-extensions` 并列）改好本地文件，**尚未提交、未 stage、未建 release、未提 PR**。

## 当前判断（对照 gate 实际代码）

| 项 | 状态 | 说明 |
|---|---|---|
| `dsh.bundle` 声明 | ✅ | `dsh-extensions/stock-market/package.json` |
| 目录位置 | ✅ | 任何目录都可以：gate 的 `hasBundle(repo, sub)` 只读 `contents/<sub>/package.json`，声明了 `dsh.bundle` 就通过，**不校验目录名与深度**（`scripts/check-submission.mjs`）。文档里 “root, or a `packages/` · `plugins/` · `apps/` subpackage” 只是举例 |
| 条目 slug | ✅ | `scripts/lib/entries.mjs` 的 `slugFor()`：路径按 `/`→`-` 拼接，`dsh-extensions/stock-market` → `iewiewiew__extensions--dsh-extensions-stock-market` |
| 仓库年龄 | ✅ | `iewiewiew/extensions` 最早提交 2026-03-05，超过 1 天 |
| 仓库可见性 | 需确认 | gate 要读 `package.json`，仓库必须公开 |
| `dsh-plugin` topic | ❌ 需你操作 | GitHub 仓库设置里添加 |
| 图标位图 | ✅ `assets/icon-180.png` | 列表只收 GitHub 托管位图，`icon.svg` 不被接受 |
| 截图 | ⏳ 待拍 | 见 `screenshots.md`；暂不建 `screenshots.json` |
| 安装产物 | ⚠️ 待上传 | 子目录无法按 GitHub 源码直装，需在 GitHub Release 挂 `.tgz` 并用条目 `tarball:` 指向它 |
| npm 包名 | ✅ 空闲 | 2026-12-10 查 `registry.npmjs.org/dsh-stock-market` 404 |

## 条目（路线 B）

- 提交文件：`data/plugins/iewiewiew__extensions--dsh-extensions-stock-market.yml`
- 内容见同目录 `awesome-dsh-plugin.yml`：

```yaml
url: https://github.com/iewiewiew/extensions/tree/master/dsh-extensions/stock-market
name: iewiewiew/extensions#stock-market
```

- `icon` 指向 `raw.githubusercontent.com/iewiewiew/extensions/master/dsh-extensions/stock-market/assets/icon-180.png`（仓库默认分支是 `master`，不是 `main`）
- `tarball` 指向 `releases/download/dsh-stock-market-v0.0.1/dsh-stock-market-0.0.1.tgz`：**钉住 tag**、文件名带版本。
  为什么不写 `latest/download/…`：本仓库是五端合集，`latest` release 可能被别的端占用；而 `latest/download/` 又只按字面取文件名，换个版本就会 404。钉 tag 的代价是每次发版要改一行条目。tarball 的 URL 与插件在仓库里的目录无关，挪目录不用改。

## 安装产物（tarball）

```sh
cd dsh-extensions/stock-market
pnpm pack --pack-destination /tmp/stock-market-release
# → /tmp/stock-market-release/dsh-stock-market-0.0.1.tgz
gh release create dsh-stock-market-v0.0.1 \
  /tmp/stock-market-release/dsh-stock-market-0.0.1.tgz \
  --title "stock-market v0.0.1" --notes "DSH stock-market plugin 0.0.1"
```

用户安装：`dsh plugin add https://github.com/iewiewiew/extensions/releases/download/dsh-stock-market-v0.0.1/dsh-stock-market-0.0.1.tgz`（或下载后本地 `dsh plugin add ./dsh-stock-market-0.0.1.tgz`）。

`files` 已包含运行时所需（`index.js`、`client.js`、`lib`、`cordis.patch.yml`、`locale`、`docs`、`icon.svg`、`README.md`），`tests/`、`release/`、`assets/` 不会进包。

## npm（可选，不影响收录）

- `package.json` 仍是 `private: true`，只用于阻止误发布。要发 npm 时删掉，并确认 `repository` 仍指回被收录的仓库（`repository.directory` 是 `dsh-extensions/stock-market`，这是 monorepo 场景下指回本仓库的正确写法）。
- 发版坑：`npm publish` 打印 `+ name@version` 不等于装得上（可能只有 `0.0.0-stage` 占位或 tarball 短暂 404）；以 `dist-tags.latest` 与 `dist.tarball` 可下载为准。`dsh plugin add` 默认不装 24 小时内发布的版本，试用写 `dsh-stock-market@0.0.1`。国内镜像可能滞后，必要时 `curl -X PUT https://registry.npmmirror.com/dsh-stock-market/sync`。
- `engines.dsh` 现在是 `>=0.2.2-rc.1 <0.3.0 || >=0.3.0-rc.1 <0.4.0`：上界必须带 `0.3.0-rc.1` 这样的预发布分支，否则 node-semver 会静默排除 `0.3.0-rc.1` 这类预发布构建。
- `@deepseek-ai/*` 应声明为 `peerDependencies` 并带显式预发布分支——本插件零依赖，不涉及。

## 提交前自查

- [ ] 仓库公开、已加 `dsh-plugin` topic
- [ ] GitHub Release `dsh-stock-market-v0.0.1` 已建，且 tarball 链接可下载（否则条目里的 `tarball` 会 404）
- [ ] `assets/icon-180.png` 已提交到 `master`
- [ ] 条目文件名 = `iewiewiew__extensions--dsh-extensions-stock-market.yml`
- [ ] 在收录仓库里 `npm ci && node scripts/generate-readme.mjs` 本地跑通
- [ ] 只改自己的条目文件，不手改生成的 README

## 本目录文件

| 文件 | 用途 |
|---|---|
| `awesome-dsh-plugin.yml` | 条目草稿，复制为收录仓库的 `data/plugins/iewiewiew__extensions--dsh-extensions-stock-market.yml` |
| `screenshots.md` | 截图要求、拍什么、`screenshots.json` 格式与放置规范 |
