# 发布到插件市场（待提交）

目录：`dsh-extensions/gitee`。本地材料已齐，**尚未 commit / push / 建 release / 提 PR**。

## 提交到 awesome-dsh-plugin

只加一个文件：`data/plugins/iewiewiew__extensions--dsh-extensions-gitee.yml`，内容就是本目录的 `awesome-dsh-plugin.yml`：

```yaml
url: https://github.com/iewiewiew/extensions/tree/master/dsh-extensions/gitee
name: iewiewiew/extensions#gitee
category: tools
icon: https://raw.githubusercontent.com/iewiewiew/extensions/master/dsh-extensions/gitee/assets/icon-180.png
tarball: https://github.com/iewiewiew/extensions/releases/download/dsh-gitee-v0.1.0/dsh-gitee-0.1.0.tgz
description:
  en: Gitee workbench for DeepSeek Harness — inbox, pull requests, issues, code, branches and tags, with page-managed token.
  zh: DeepSeek Harness 的 Gitee 工作台：待办、PR、Issue、代码、分支与标签，令牌在页面维护。
```

## 顺序

1. 本地验证：
   ```sh
   cd dsh-extensions/gitee && npm test
   cd ../.. && node scripts/validate.mjs all
   node scripts/release.mjs dsh/gitee   # 生成并检查 TGZ（release-artifacts/）
   ```
2. 提交并推送物料（`docs/DETAIL.md`、`assets/icon-180.png`、`release/`、代码与文档）：
   ```sh
   git add -A && git commit -m "dsh-gitee: market detail, icon and release docs" && git push
   ```
3. 建 Release 并上传 tarball（`tarball` 必须先可下载，否则市场详情页会 404）：
   ```sh
   gh release create dsh-gitee-v0.1.0 release-artifacts/dsh-gitee-0.1.0.tgz \
     --title "[DSH] Gitee v0.1.0" --notes-file <(node scripts/release.mjs dsh/gitee --dry-run)
   ```
4. 向 awesome-dsh-plugin 提 PR：新增上面的 yml 文件。
5. 市场合并后，用干净 profile 从市场安装，实测：设置令牌 → 待办 → PR / Issue → 仓库代码与分支 / 标签创建。

## 截图

四张截图已放入 `assets/` 并按「待办 → PR → 仓库 → Issue」写入插件 `README.md` 的「界面预览」，**不再使用 `screenshots.json`**，由市场从 README 抽图。
