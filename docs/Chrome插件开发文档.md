[TOC]

<h1 align="center">Chrome 插件开发文档</h1>



## 概述

Chrome 扩展（Extension）是在浏览器内增强能力的程序，当前主流为 **Manifest V3（MV3）**。本仓库示例位于：

```
chrome-extensions/stock-market/
```

该插件实现：popup 展示自选股行情、后台 Service Worker 代理新浪接口、`chrome.storage` 持久化、导出/导入 JSON。



## 初始化项目

### 最小目录结构

无需脚手架，手动创建即可：

```
my-extension/
├── manifest.json          # 扩展清单（入口配置）
├── background/
│   └── service-worker.js  # 后台脚本（MV3 无持久后台页）
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── shared/                # 可选：popup / background 共用逻辑
├── rules/                 # 可选：declarativeNetRequest 规则
└── assets/                # 图标 stock-icon.png
```

### manifest.json 要点（MV3）

```json
{
  "manifest_version": 3,
  "name": "扩展名称",
  "version": "1.0.0",
  "description": "一句话描述",
  "permissions": ["storage"],
  "host_permissions": ["https://example.com/*"],
  "background": {
    "service_worker": "background/service-worker.js"
  },
  "action": {
    "default_popup": "popup/popup.html",
    "default_title": "悬停提示",
    "default_icon": {
      "16": "assets/stock-icon.png",
      "48": "assets/stock-icon.png",
      "128": "assets/stock-icon.png"
    }
  },
  "icons": {
    "16": "assets/stock-icon.png",
    "48": "assets/stock-icon.png",
    "128": "assets/stock-icon.png"
  }
}
```

| 字段 | 说明 |
|------|------|
| `manifest_version` | 必须为 `3` |
| `permissions` | 扩展 API 权限，如 `storage`、`tabs` |
| `host_permissions` | 跨域访问域名，fetch 外部 API 时需要 |
| `background.service_worker` | 替代 MV2 的 background page，按需唤醒 |
| `action.default_popup` | 点击工具栏图标弹出的页面 |

本仓库 `stock-market` 还使用 `declarativeNetRequest` 为新浪接口自动补 Referer，见 `rules/sina-referer.json`。



## 开发调试

### 加载未打包扩展

1. 打开 `chrome://extensions/`
2. 开启右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择目录：`chrome-extensions/stock-market`

### 修改代码后刷新

| 修改位置 | 操作 |
|----------|------|
| popup / shared / import 页面 | 关闭 popup 后重新打开，或右键扩展图标 → **重新加载** popup |
| manifest.json / service worker / DNR 规则 | 在 `chrome://extensions/` 点击扩展卡片上的 **重新加载** |
| declarativeNetRequest 规则 | 重新加载扩展后规则才会生效 |

### 调试入口

- **Popup**：扩展图标右键 →「检查弹出内容」→ DevTools
- **Service Worker**：`chrome://extensions/` → 扩展详情 →「Service Worker」→ 检查
- **独立页面**（如 `import/import.html`）：在扩展详情中点击对应页面链接打开后 F12

### 常见调试技巧

```javascript
// popup / content script
console.log('popup', data);

// service worker（在 SW 的 DevTools 里看）
console.log('background', message);
```



## 核心模块说明

### 1. Popup（用户界面）

- 由 `action.default_popup` 指定 HTML
- 尺寸由 CSS 控制（本仓库 `body { width: 380px; }`）
- **注意**：popup 失去焦点会关闭，JS 上下文销毁；不适合在 popup 内用隐藏 `<input type="file">` 做导入（易导致窗口缩窄或选文件失效）
- 本仓库导入方案：点击导入后 `chrome.windows.create` 打开屏幕居中的 `import/import.html`，在该窗口内选文件（勿在 popup 内触发文件选择器）

### 2. Service Worker（后台）

MV3 后台为事件驱动的 Service Worker，**不是**一直运行的页面。

```javascript
// background/service-worker.js
importScripts('../shared/utils.js');

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.type === 'FETCH_QUOTES') {
    fetchSinaQuotes(message.codes)
      .then(function (data) { sendResponse({ ok: true, data: data }); })
      .catch(function (err) { sendResponse({ ok: false, error: err.message }); });
    return true; // 异步响应必须 return true
  }
});
```

- 使用 `importScripts()` 加载共用脚本（不支持 ES module `import` 除非打包）
- 向 popup 发请求时用 `chrome.runtime.sendMessage` / `onMessage`，异步回调需 `return true`

### 3. 消息通信（popup ↔ background）

**popup 侧**（`shared/api.js`）：

```javascript
chrome.runtime.sendMessage(
  { type: 'FETCH_QUOTES', codes: ['sh600519'] },
  function (response) {
    if (chrome.runtime.lastError) { /* 处理 */ }
    if (response.ok) { /* 使用 response.data */ }
  }
);
```

**background 侧**：见上一节 `onMessage` 监听。

### 4. 存储（chrome.storage）

本仓库封装在 `shared/storage.js`：

| API | 用途 |
|-----|------|
| `chrome.storage.sync` | 跨设备同步（有配额限制） |
| `chrome.storage.local` | 仅本机，容量更大 |

```javascript
chrome.storage.sync.get({ watchlist: [] }, function (result) {
  var list = result.watchlist;
});
chrome.storage.sync.set({ watchlist: list });
```

自选股导入格式见下文「数据导入导出」。

### 5. 网络请求与 DNR

扩展内 `fetch` 跨域需 `host_permissions`。部分站点还要求 Referer / User-Agent。

本仓库双重保障：

1. **declarativeNetRequest**（`rules/sina-referer.json`）自动改请求头  
2. **background fetch** 时显式设置 `referrer`、`User-Agent`，响应用 `TextDecoder('gbk')` 解码

本地验证接口（与 `我的草稿.md` 一致）：

```bash
curl -H "User-Agent: Mozilla/5.0 ..." \
  -H "Referer: https://finance.sina.com.cn/" \
  "http://hq.sinajs.cn/list=sh600519"
```

### 6. Content Script（本仓库未用）

向**网页 DOM** 注入脚本时使用：

```json
"content_scripts": [{
  "matches": ["https://www.example.com/*"],
  "js": ["content.js"],
  "css": ["content.css"]
}]
```

需额外权限时注意 `host_permissions` 与页面 CSP。



## 本仓库 stock-market 架构

```
stock-market/
├── manifest.json
├── background/service-worker.js   # 新浪行情 fetch + 消息响应
├── popup/                         # 行情列表 + 自选股管理
├── import/                        # 导入备用页（独立标签）
├── shared/
│   ├── utils.js                   # 代码规范化、解析新浪响应
│   ├── storage.js                 # watchlist / settings / 导入解析
│   └── api.js                     # popup → background 拉行情
├── rules/sina-referer.json        # DNR 请求头规则
└── assets/                        # stock-icon.png
```

### 数据流

```
用户打开 popup
  → popup.js 读取 storage 自选股
  → api.js sendMessage FETCH_QUOTES
  → service-worker fetch hq.sinajs.cn
  → utils.parseSinaResponse
  → popup 渲染列表，定时刷新
```

### 股票代码规范

| 输入示例 | 规范化结果 |
|----------|------------|
| `600519` | `sh600519` |
| `000001` | `sz000001` |
| `700` / `hk00700` | `hk00700` |

最多 **20** 支自选股（`MAX_WATCHLIST`）。



## 数据导入导出

### 导出格式

```json
{
  "version": 1,
  "exportedAt": "2026-05-29T12:00:00.000Z",
  "watchlist": [
    { "id": "xxx", "code": "sh600519", "name": "贵州茅台" }
  ]
}
```

### 导入格式

支持两种 JSON：

1. 带 `watchlist` 字段的对象（与导出一致）  
2. 直接为数组：`[{ "code": "600519", "name": "贵州茅台" }]`

必填字段：`code`；`name`、`id` 可选。按 `code` 去重，无效项忽略。



## 打包与发布

### 打包为 .crx / .zip

1. `chrome://extensions/` → **打包扩展程序**
2. 扩展根目录选 `chrome-extensions/stock-market`
3. 首次可留空私钥，生成 `.pem` 与 `.crx`；**提交商店用 zip**

或命令行（仅 zip，不含密钥）：

```bash
cd chrome-extensions/stock-market
zip -r ../stock-market.zip . -x "*.DS_Store" -x "_metadata/*"

cd chrome-extensions/wangmanyu
zip -r ../wangmanyu.zip . -x "*.DS_Store" -x "_metadata/*"
```

### 发布 Chrome Web Store

1. 注册 [Chrome 开发者账号](https://chrome.google.com/webstore/devconsole)（一次性费用）
2. 新建商品，上传 zip
3. 填写商店说明、截图、隐私政策（若使用 `host_permissions` / 收集数据需说明）
4. 提交审核

版本迭代：修改 `manifest.json` 的 `version`，重新打包上传。

### 安装插件步骤

1. 解压 wangmanyu.zip 
2. 浏览器访问 chrome://extensions/
3. 加载未打包的扩展程序，选择解压文件目录进行导入



## 知识碎片

- 新浪行情接口：`http://hq.sinajs.cn/list=${code}`，多只用逗号：`list=sh600519,sz000001`
