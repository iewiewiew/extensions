# 股市行情 Chrome 插件

点击浏览器工具栏插件图标，查看 A 股、港股、美股和贵金属自选行情。

## 功能

- **行情列表**：popup 中展示自选股名称、价格、涨跌幅（红涨绿跌）
- **自动刷新**：交易时段 popup 打开时每 5 秒刷新
- **自选股管理**：在行情页搜索添加、删除和拖拽排序（最多 20 支）
- **数据互通**：导入、导出统一 JSON，可与 IDEA、VS Code 插件交换自选股
- **跳转详情**：点击股票行在新标签页打开新浪行情页

## 安装（开发者模式）

1. 打开 Chrome，访问 `chrome://extensions/`
2. 开启右上角「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择目录：`chrome-extensions/stock-market`

## 使用

1. 点击工具栏插件图标，查看自选股行情
2. 在顶部搜索股票并添加（如 `600519`、`sh600519`、`hk01810`）
3. 点击顶部「导入 / 导出」备份或迁移自选股
4. 点击 ↻ 手动刷新，点击股票行跳转新浪行情页
5. 点击行情卡片右上角 × 删除，拖拽卡片调整顺序

## 项目结构

```
stock-market/
├── manifest.json
├── background/service-worker.js   # 新浪接口代理
├── popup/                         # 行情、自选股和导入导出
├── shared/transfer.js             # 统一 JSON 格式转换
├── shared/                        # 行情与存储模块
├── tests/                         # 数据交换测试
└── assets/                        # 图标
```

交换格式见 [`../../docs/tmp/股票自选股交换格式.md`](../../docs/tmp/股票自选股交换格式.md)。

## 数据源

- 新浪财经：`http://hq.sinajs.cn/list=${code}`（需 Referer 头，见 `rules/sina-referer.json`）
