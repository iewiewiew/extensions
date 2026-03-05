# Markdown 长图

OpenIDEA 插件，将项目内的 Markdown 导出为 **1080 像素宽的 PNG 长图**，保留常规 Markdown 排版。

![](static/images/右键导出长图.png)

## 使用

1. 在 OpenIDEA 0.1.55 或更高版本中启用「Markdown 长图」，并授予 `project.read` 权限。
2. 打开项目里的 Markdown 文件（`.md`、`.markdown` 或 `.mkd`）。在编辑器或项目树右键菜单中点击 **导出长图**。
3. 导出弹窗显示进度，生成长图后自动打开 PNG 保存对话框，保存后在导出弹窗中预览。导出会读取编辑器中的最新内容，包括未保存的修改。

支持项目内的相对路径图片（单张最多 4 MiB，合计最多 8 MiB）。跳过的图片会显示占位提示。超长文档可按弹窗提示分篇导出。支持脚注、定义列表、提示块和部分 HTML 排版标签。远程图片使用占位提示，Mermaid 和公式保留源文本。

遇到读取超时，确认文件位于已打开的项目中、插件已获读权限，再重试。更新本地链接版后，在 **Settings → Plugins → Markdown 长图** 点击 **Reload from disk**。

## 本地开发

在插件目录运行：

```bash
cargo test
openidea-plugin build
openidea-plugin link
openidea-plugin pack .
```

打包生成的 `.oiplugin` 文件放在本插件目录下。
