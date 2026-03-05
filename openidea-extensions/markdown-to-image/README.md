# Markdown 长图

OpenIDEA 插件，将项目内的 Markdown 或 HTML 导出为 PNG、JPEG 长图或 A4 PDF。

![](static/images/右键导出长图.png)

## 使用

1. 在 OpenIDEA 0.1.55 或更高版本中启用「Markdown 长图」，并授予 `project.read` 与 `ide.commands` 权限（见下方「权限」）。
2. 打开项目里的 Markdown（`.md`、`.markdown`、`.mkd`）或 HTML（`.html`、`.htm`）。在编辑器或项目树右键菜单中选择 **导出**，在弹窗中勾选一种或多种格式。默认勾选 PNG。勾选多种格式时会依次弹出保存对话框。
3. 保存对话框默认使用源文件所在目录和同名文件。保存后会定位到实际保存位置：项目内在项目视图中选中文件，项目外在系统文件管理器中显示。定位失败时，弹窗会显示保存路径。

HTML 文档会内联本地样式表与图片、把文档 CSS 作用域隔离到导出容器里，并按内容自然宽度自适应。HTML 里的脚本不会执行，远程资源不会加载。

HTML 长图按片渲染，保留照片裁切、遮罩和图注层叠。JPEG 超过单张画布预算时，可以按弹窗提示分篇导出。PDF 按 A4 分页，页面内容以图像嵌入。

支持项目内的相对路径图片（单张最多 8 MiB，合计最多 16 MiB）。跳过的图片会显示占位提示。超长文档可按弹窗提示分篇导出。支持脚注、定义列表、提示块和部分 HTML 排版标签。远程图片使用占位提示，Mermaid 和公式保留源文本。

遇到读取超时，确认文件位于已打开的项目中、插件已获读权限，再重试。更新本地链接版后，在 **Settings → Plugins → Markdown 长图** 点击 **Reload from disk**。

## 权限

- `project.read`（必需，低风险）：读当前文档和它引用的本地图片。
- `ide.commands`（必需）：保存后调用 OpenIDEA 的项目视图或系统文件管理器定位命令。

## 本地开发

在插件目录运行：

```bash
cargo test
openidea-plugin build
openidea-plugin link
openidea-plugin pack .
```

打包生成的 `.oiplugin` 文件放在本插件目录下。
