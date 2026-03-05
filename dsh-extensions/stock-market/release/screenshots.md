# 截图（商店/详情页）

收录文档里截图是**可选项**：不声明 `screenshots.json` 时，市场会从你的 README 里抽取图片。声明它的唯一好处是控制展示的顺序与取舍，所以现在没有截图就不创建该文件——挂一堆不存在的路径只会让市场显示破图。

## 要拍的两张

| 序号 | 画面 | 为什么 |
|---|---|---|
| 1 | 右栏「行情」面板：自选列表 + 鼠标悬停在某一行时浮出的报价 tooltip（今开/最高/最低/昨收/振幅/成交额） | 一眼说明「这是什么、能干什么」，也是本插件与四端 IDE 版最大的不同点 |
| 2 | 会话头「行情」按钮的悬停预览（自选列表浮层），或 **Settings › 股市行情** 设置页 | 说明「面板收起时也能扫一眼」与「可调刷新间隔/默认市场」 |

## 拍摄与裁切

1. 打开 DSH，会话头点「行情」把面板开在右栏，加入 2–4 只自选（A 股、港股、贵金属各一最好，能体现四市场）；
2. 鼠标悬停在某一行上，等 tooltip 出现再截图（macOS：`⌘⇧4` 框选，或 `⌘⇧5` 选窗口）；
3. 只裁面板与 tooltip 区域，**不要带会话正文与自选以外的个人内容**；深色/浅色主题各拍一张也可以。
4. 建议尺寸：宽 1200–1600px（Retina 直接 2× 截图更清楚），png/jpg 均可，单张控制在 1 MB 内。

## 放置与声明

图片放进插件仓库的 `assets/`：

```
assets/screenshot-1.png
assets/screenshot-2.png
```

在 `package.json` 旁边（本插件目录根）建 `screenshots.json`：

```json
["assets/screenshot-1.png", "assets/screenshot-2.png"]
```

带字段名的写法同样有效：

```json
{"screenshots": ["assets/screenshot-1.png", "assets/screenshot-2.png"]}
```

## 规则（收录方会拒绝的写法）

- 1–8 张；
- 相对路径不能以 `/` 开头，不能含 `..`，不能跳出插件目录；
- 用绝对 URL 也行，但必须是 GitHub 托管的 https（`raw.githubusercontent.com`、`user-images.githubusercontent.com`、`camo.githubusercontent.com`、`github.com` 附件）；第三方图床会被拒；
- 换了截图就推自己的仓库，市场下次构建自动生效——不用回来提 PR。
