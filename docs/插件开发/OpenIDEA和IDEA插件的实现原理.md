# OpenIDEA 与 IDEA 插件的实现原理

一句话：**IDEA 插件是“往 IDE 进程里塞代码”，OpenIDEA 插件是“给 IDE 递一个受控的 WebAssembly 组件”**。前者和 IDE 共享一个 JVM、一套对象；后者跑在沙箱里，只能通过声明的 host 接口做事。

本文以本仓库的 `openidea-extensions/stock-market/`（OpenIDEA）与 `idea-extensions/stock-market/`（IntelliJ IDEA）为实例，说明两者的加载、通信、UI、权限、分发方式。

---

## 一、IntelliJ IDEA：类加载器 + 扩展点

### 1. 插件是什么

一个 jar/zip，内含：

- `META-INF/plugin.xml`：插件 id、名称、版本、`since-build` / `until-build`、依赖插件、扩展点注册（`<extensionPoint>` / `<extensions>`）、Action、Service、监听器；
- 编译好的 JVM 字节码（Java/Kotlin）；
- 可选资源（图标、HTML、模板）。

```xml
<idea-plugin>
  <id>com.github.stockmarket</id>
  <name>股市行情</name>
  <depends>com.intellij.modules.platform</depends>
  <extensions defaultExtensionNs="com.intellij">
    <toolWindow id="StockMarket" factoryClass="...StockToolWindowFactory"/>
    <applicationService serviceImplementation="...StockSettingsState"/>
  </extensions>
  <actions>
    <action id="Stock.Refresh" class="...RefreshAction"/>
  </actions>
</idea-plugin>
```

### 2. 怎么加载

- IDE 启动时读取所有插件的描述符，建立插件注册表；
- 为每个插件创建独立的 `PluginClassLoader`（父加载器是平台/核心类加载器），插件的类从自己的 jar 里加载，可以声明依赖其它插件；
- 按 `plugin.xml` 实例化 Service、注册 Action/扩展，`ToolWindowFactory` 在窗口创建时被调用；
- 插件与 IDE **共享同一个 JVM、同一份对象图**，拿到的是真实的 `Project`、`PSI`、`VirtualFile`、`Editor` 引用。

### 3. 能做什么

平台 API 几乎不设防：读写 VFS、解析 PSI、改文档、发起进程、访问网络、弹 Dialog、画 Swing 组件。**没有能力授权模型**——安装插件等于允许它在 IDE 进程里执行任意代码，所以 Marketplace 的审核与插件签名是“信任背书”，不是技术隔离。

### 4. UI 与生命周期

- UI 由插件自己用 Swing/JBUI 绘制（`ToolWindowFactory`、`DialogWrapper`、编辑器组件），像素归插件管；
- 组件有 `init` / `dispose`；安装、卸载、升级通常需要重启 IDE，动态卸载能力有限；
- 插件异常可能影响整个 IDE 进程；插件之间靠类加载器隔离命名空间，但**不是安全边界**。

### 5. 分发

JetBrains Marketplace：jar + 兼容版本区间（`since-build`/`until-build`），IDE 负责下载、校验、安装、更新；`Plugin Verifier` 做 API 兼容性检查。

---

## 二、OpenIDEA：WIT 接口 + WASM 组件 + 能力沙箱

### 1. 插件是什么

一个目录（打包后是 `.oiplugin`，本质是 zip）：

```
plugin.toml          # 清单：id、version、engines.openidea、capabilities、contributes
dist/plugin.wasm     # wasm32-wasip2 组件
web/                 # 可选：WebView 页面
settings/ locales/ icon.svg ...
SIGNATURE.json       # 发布者 Ed25519 签名
```

`plugin.toml` 的贡献点决定插件在 IDE 里“长什么样”：

```toml
id = "iewiewiew.stock-market"
engines.openidea = "^1.18"

[capabilities]
required = ["storage"]
optional = ["net:hq.sinajs.cn", "net:push2his.eastmoney.com"]

[[contributes.commands]]
id = "refresh"
title = "行情：刷新"

[[contributes.views]]
id = "watchlist"
title = "行情"
location = "right"
web = "web/index.html"

[[contributes.statusBar]]
id = "quote"
text = "行情 —"
command = "show"
```

### 2. 怎么加载

- IDE 的 Rust 宿主（`ide-host`）读取清单，把贡献点注册进 IDE 的 UI（命令、菜单、快捷键、视图、状态栏、设置页）；
- 插件代码是一个 **WebAssembly Component Model 组件**（`wasm32-wasip2`），由宿主实例化；
- 插件与 IDE 之间**没有共享对象**，只有 WIT 定义的导入/导出接口：`host::fetch`、`host::storage`、`host::notify`、`views`、`tasks`……每次调用都跨边界序列化，而不是传指针；
- Rust SDK（`openidea-plugin`）把 WIT 包成安全 Rust API，入口是 `register_plugin!(Main)`，命令在 `Plugin::run_command` 里分发。

```rust
impl Plugin for StockMarket {
    fn run_command(&mut self, id: &str, ctx: &Invocation, _arg: Option<&str>)
        -> Result<Option<String>, Error>
    {
        match id {
            "refresh" => self.command_refresh(),
            "show" => { host::reveal_view("watchlist")?; Ok(None) }
            other => Err(format!("unknown command {other}").into()),
        }
    }
}
register_plugin!(StockMarket, views);
```

### 3. 能力与沙箱

清单里声明能力，安装时用户逐项授权：

| 能力 | 解锁 | 风险 |
|---|---|---|
| `storage` | `host::storage` 键值存储 | 低 |
| `net:<host>` | HTTPS 请求该 host（响应体是字节） | 中 |
| `net.http:<host>` | 明文 HTTP | 中 |
| `project.read/write` | 读项目文件 / 写项目文件 | 低 / 高 |
| `process:<program>` | 运行指定程序（按路径+哈希钉住） | 高 |
| `fs.read/write:<path>` | 项目外文件 | 高 |

没授权就返回 `Error::Denied`，插件必须自己降级。SDK 里没有“直接调 IDE 内部函数”的路子，能做的只有声明的 host 接口。

### 4. UI：声明式视图或沙箱 WebView

插件不画像素。两种方式：

1. **声明式数据**：返回 `View { toolbar, body: Body::Table/Tree/List/Form/Html }`，宿主用 IDE 自己的组件渲染（主题、键盘、搜索都是 IDE 的）；
2. **WebView 页面**：`web/index.html` 装在沙箱 iframe 里，**没有网络、没有 IDE API**，只能通过 `openidea.postMessage` ↔ `host::post_view_message` 和插件通信。

我们的行情窗用第 2 种：页面负责表格、图表、计时器；取数、解码、解析全在 wasm 里完成，因为页面自己不能联网。

### 5. 生命周期与预算

- 懒加载：命令、视图、事件触发时才实例化，不拖慢启动；
- 单次命令/事件/渲染 **5 秒预算**，长任务用 `host::begin_task` 延长（图表请求已用）；
- **没有线程、没有常驻定时器**；`on-schedule` 最短 60 秒且只投给空闲插件——所以 15 秒刷新计时器放在页面里；
- 实例闲置 **5 分钟回收**，跨重启状态只能放 `host::storage` 或插件私有目录；
- 崩溃只掉当前实例，连续三次标记 **Failed**，可重启；不会拖垮 IDE 主进程。

### 6. 分发与校验

- 中央 registry（`l0ng-ai/openidea-plugins`）只登记：包 URL、SHA-256、发布者公钥、`engines.openidea`；
- CI 下载包、校验 SHA-256、用最新 IDE 跑 `openidea-plugin check`、验证 Ed25519 签名；
- IDE 安装到 `plugins/<id>/<version>/` 并写 `active` 指针，启动失败可回滚到 `previous`；
- 用户授权记录在 `grants.json`，按插件 id / 包哈希比对；升级不新增能力时沿用原授权。

---

## 三、对照表

| 维度 | IntelliJ IDEA 插件 | OpenIDEA 插件 |
|---|---|---|
| 运行时 | JVM，与 IDE 同进程 | WebAssembly 组件，宿主进程内沙箱 |
| 语言 | Java / Kotlin | Rust（当前 SDK），目标 `wasm32-wasip2` |
| 与 IDE 交互 | 直接调用平台对象/API | WIT host 函数，跨边界序列化 |
| 权限模型 | 无，安装即全信任 | 能力清单 + 用户逐项授权，可拒可撤 |
| UI | 插件用 Swing/JBUI 自绘 | 宿主渲染声明式视图，或沙箱 WebView |
| 生命周期 | init/dispose，多需重启 | 懒加载、5 分钟闲置回收、热重载 |
| 定时/并发 | 线程、Swing Timer 任意用 | 无线程、无定时器；任务 + 页面计时器 |
| 分发 | Marketplace jar | `.oiplugin` + registry 索引 + 签名/哈希 |
| 版本约束 | `since-build` / `until-build` | `engines.openidea`（插件 API 版本） |
| 故障隔离 | 异常可能影响 IDE | 只掉插件实例，可重启/回滚 |
| 审核重点 | 功能、兼容性、恶意代码 | 源码公开、能力理由、签名与包一致性 |

---

## 四、两种模型各自的取舍

**IDEA 模型**胜在能力深度：插件能拿到 PSI、索引、重构、调试器内部对象，能做到“和 IDE 原生功能一样深”。代价是安全边界为零，插件质量直接决定 IDE 稳定性，且只能用 JVM 生态。

**OpenIDEA 模型**胜在边界清晰：能力显式、崩溃隔离、语言无关（理论上任何能编出 WASI 组件的语言都行）、分发可校验。代价是“隔着一层协议”：不能直接摸 IDE 对象，UI 要按宿主的数据模型表达，长任务要自己开 task，定时器只能借页面或 `on-schedule`。

对插件作者的实际影响：

- **做 IDE 深度集成**（重构、索引、检查器）：IDEA 的扩展点模型更顺手；
- **做独立工具面板**（行情、日志、HTTP、数据库客户端）：OpenIDEA 的声明式视图/沙箱 WebView 足够，且不用操心线程与崩溃；
- **安全敏感场景**（起进程、读项目外文件）：OpenIDEA 的能力授权让用户能看懂“它要干什么”，IDEA 只能靠信任。

---

## 五、本仓库两个实现的对照

| | `idea-extensions/stock-market` | `openidea-extensions/stock-market` |
|---|---|---|
| 语言/产物 | Kotlin → jar | Rust → `wasm32-wasip2` → `.oiplugin` |
| UI | Swing ToolWindow + Dialog + 表格模型 | 声明式工具窗 + 沙箱 WebView 页面 |
| 数据层 | `SinaHttpClient` 直连（OkHttp，设 Referer） | `host::fetch`（能力 `net:` 授权），GBK 由 `encoding_rs` 解码 |
| 状态 | `StockSettingsState`（IDE 配置） | `host::storage`（`watch.v1` / `cache.v1`） |
| 刷新 | Swing Timer / 线程 | 页面 `setTimeout` + 插件取数 |
| 分发 | IDE 插件市场 / 本地 jar | `.oiplugin` + registry |
| 失败影响 | 异常可能影响 IDE | 只掉插件实例，提示后保留缓存 |

两者共享同一套业务语义：四市场代码映射、`stock-market-watchlist` v1 自选格式、交易时段判断、贵金属换算规则，所以自选文件可以互相导入。

---

## 六、参考

- OpenIDEA 插件文档：<https://openidea.sh/en/plugins>
- OpenIDEA 仓库与官方插件示例：<https://github.com/l0ng-ai/openidea>
- 插件 registry：<https://github.com/l0ng-ai/openidea-plugins>
- IntelliJ Platform SDK：<https://plugins.jetbrains.com/docs/intellij/>
