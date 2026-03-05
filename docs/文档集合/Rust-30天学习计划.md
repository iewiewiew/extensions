# Rust 30 天实战计划（Java 开发者版）

> 教材：`openidea-extensions/stock-market`（OpenIDEA 股市行情插件，Rust 2021 + wasm32-wasip2）
>
> 目标：30 天掌握 Rust 常用语法，能独立写/改 CLI 小工具
>
> 投入：每天 90–120 分钟，30 天约 45–60 小时
>
> 起点：你机器上的 `rustc 1.100.1`、`wasm32-wasip2`、`openidea-plugin`、`rust-analyzer` 都已安装；插件 `cargo test --offline` 已跑通（49 个单元测试 + 10 个页面协议测试 + 3 个刷新链路测试全绿）。

---

## 0. 先把“30 天”说清楚

### 30 天能做到

- 看懂这个插件约 2500 行 Rust 源码的主干，能改命令、解析、存储、错误处理。
- 独立写出 300–800 行的 CLI 小工具，带参数、JSON、网络请求、测试和发布。
- 看到常见 Rust 编译错误不慌，知道是所有权、借用、生命周期还是类型问题。
- 能把 Java 的类、接口、枚举、Optional、异常、Stream、Maven、JUnit 这些概念，映射到 Rust 的 struct、trait、enum、Option、Result、Iterator、Cargo、`#[test]`。

### 30 天做不到

- 成为 Rust 专家，熟练使用 async/tokio、复杂生命周期、unsafe、宏。
- 写出生产级的高并发服务。
- 完全不查资料、不靠编译器提示。

> 一句话：30 天目标是“能干活”，不是“精通”。Rust 的 ownership 和 lifetime 需要长期手感，前 30 天先把常用套路练熟。

---

## 1. 为什么拿这个插件当教材

你仓库里有五端插件，只有 OpenIDEA 这端是 Rust + WebAssembly。它正好是一个“麻雀虽小、五脏俱全”的真实项目：

- 有业务：A 股/港股/美股/贵金属行情，不是玩具。
- 有真实脏活：GBK 解码、逗号分隔字段、HTTP Referer、缓存、导入导出、WebView 消息。
- 有完整语法：`struct`、`enum`、`trait`、`impl`、`Option`、`Result`、`match`、闭包、迭代器、模块、`serde_json`、错误转换、单元测试、集成测试。
- 有跨语言对照：IDEA 端用 Kotlin/JVM 写了同一套 `SinaQuoteParser`、`SinaCodeMapper`，字段位置和规则与 Rust 端一致。你可以拿 Kotlin/Java 的思路直接对照。
- 可验证：`cargo test` 能跑，`tests/fixtures/quotes.gbk` 是真实响应样本，不是假数据。
- 有缺口：线程、async、高级生命周期用得少。第 3 周用独立练习补，不硬凑。

### 读源码的顺序（不要一上来啃 807 行的 lib.rs）

| 顺序 | 文件 | 行数 | 先看什么 | 对应语法 |
|---|---|---:|---|---|
| 1 | `src/market.rs` | 312 | 市场枚举、代码规范化、`Option`、`match` | enum、impl、Option、字符串切片 |
| 2 | `src/quote.rs` | 395 | 一条报价的结构、字段解析、`Option` 链 | struct、slice、闭包、迭代器 |
| 3 | `src/store.rs` | 243 | 自选股 JSON 读写、`Result`、`let-else` | serde、Result、错误传播、测试 |
| 4 | `src/sina.rs` | 169 | URL、GBK、响应切分、测试 | bytes、迭代器、`filter_map`、`include_bytes!` |
| 5 | `src/format.rs` | 123 | 价格/涨跌/时间格式化 | 格式化、f64、Option |
| 6 | `src/session.rs` | 150 | 北京时间、交易时段 | 时间、布尔逻辑 |
| 7 | `src/lib.rs` | 807 | 插件入口、命令分发、取数链路 | trait、impl、Result、闭包、host API |
| 8 | `tests/refresh.rs` | 82 | mock host 集成测试 | 测试替身、错误降级 |
| 9 | `src/chart.rs` / `src/transfer.rs` | 319 | 图表解析、导入导出 | 可选，第二遍再看 |

---

## 2. 每天怎么学

固定 90 分钟：

| 时间 | 做什么 |
|---|---|
| 10 分钟 | 看昨天代码，回忆一个昨天遇到的编译错误 |
| 20 分钟 | 学一个概念，先看 Java/Kotlin 怎么写，再看 Rust 怎么写 |
| 45 分钟 | 动手写一个小程序，必须能 `cargo run` 或 `cargo test` |
| 10 分钟 | 读插件里对应的 30–80 行源码 |
| 5 分钟 | `git commit`，写一句“今天学会了什么” |

三条硬规则：

1. **每天必须有一个能跑的东西**。看视频不算，抄代码不算，自己写出来才算。
2. **编译器报错不要绕过**。先读第一条错误，查 `rustc --explain E0382` 这类说明，再改。
3. **不要用 `clone()` 糊弄借用检查**。可以先 clone 让程序跑起来，但当天要回头想清楚“为什么这里需要拥有，而不是借用”。

---

## 3. 30 天日程

### 第 1 周：语法地基 + ownership（Day 1–7）

| Day | 学什么 | 动手写什么 | 读插件 |
|---|---|---|---|
| 1 | 环境、Cargo、crate/package/module | `cargo new --vcs none rust-tools/rstock --bin`，打印命令行参数 | `Cargo.toml`、`rust-toolchain.toml` |
| 2 | `let`/`mut`、标量类型、函数、`if`/`loop`/`for` | 温度换算、FizzBuzz、乘法表 | `format.rs` 前 40 行 |
| 3 | ownership、move、Copy/Clone、栈与堆 | 写 5 个“use after move”错误，再分别用 clone/借用修好 | `Quote` 的字段：哪些是 `String`，哪个是 `Option<&'static str>` |
| 4 | `&T`、`&mut T`、借用规则、切片 | `sum(&[f64])`、`first_word(&str)`、用 `&mut` 改 `Vec` | `quote.rs` 的 `num`/`text` |
| 5 | struct、`impl`、方法、关联函数、`#[derive]` | 定义 `Stock { code, name, price }`，写 `new`、`change_pct`、`Display`/`Debug` | `Quote`、`WatchItem` |
| 6 | enum、`Option`、`Result`、`match`、`if let`、`let-else` | `Market` 枚举 + `parse` + `label`；`safe_div` 返回 `Option`；`read_number` 返回 `Result` | `market.rs` 1–50 行；`store.rs` 93–136 行 |
| 7 | 小工具 1 + 复盘 | CLI `market-code`：输入代码，输出市场、规范代码、新浪代码；加测试 | `market.rs` 80–181 行 |

### 第 2 周：集合、抽象、工程化（Day 8–14）

| Day | 学什么 | 动手写什么 | 读插件 |
|---|---|---|---|
| 8 | `Vec`、`HashMap`、`HashSet`、切片 | 从 stdin 读文本，统计词频 | `lib.rs` 里 `HashSet` 去重、`Vec` 结果 |
| 9 | 迭代器、闭包、`map`/`filter`/`filter_map`/`collect`/`retain` | 把第 8 天的 for 循环改成迭代器链 | `sina.rs` `quote_payloads`；`lib.rs` `any_open`、`retain` |
| 10 | trait、`impl Trait for`、默认方法、trait object | 定义 `Describe` trait，给 `Market`/`Stock` 实现；写一个 `&dyn Describe` | `impl Plugin`、`impl Views`、`register_plugin!` |
| 11 | 泛型、trait bound、`impl Trait` | 泛型 `largest<T: PartialOrd + Copy>`；`parse_list<T: FromStr>` | 标准库 `Vec`/`HashMap` 的泛型用法 |
| 12 | 模块、`pub`、`use`、crate、lib/bin | 把 `rstock` 拆成 `lib.rs` + `main.rs` | `lib.rs` 顶部 `mod` 树；`Cargo.toml` 的 `[lib]` |
| 13 | `Result`、`?`、`From`、自定义错误、panic vs error | 定义 `RstockError`，给 `From<std::io::Error>`；把 `unwrap` 换成 `?` | `store::load`、`fetch_quotes` 的错误路径 |
| 14 | 测试、fixture、集成测试 | 给解析器加单元测试；用 `include_bytes!` 读 `quotes.gbk`；`cargo test` | `sina.rs` 测试模块；`tests/refresh.rs` |

**第 2 周交付**：`rstock` 能离线解析 `quotes.gbk`，有 3–5 个测试，`cargo test` 全绿。

### 第 3 周：进阶 + 真实网络工具（Day 15–21）

| Day | 学什么 | 动手写什么 | 读插件 |
|---|---|---|---|
| 15 | 生命周期 `'a`、`'static`、省略规则 | `first_word(&str) -> &str`；写一个持有 `&str` 的 `Parser<'a>` | `Option<&'static str>`、`page_url` 的返回类型 |
| 16 | `Box`、`Rc`、`RefCell`、`Arc`、`Mutex` | 单线程共享计数器，再加 `Rc<RefCell>` 版本；想清楚为什么需要 | `lib.rs` 里 `HashMap`/`Vec` 的所有权 |
| 17 | 线程、`move`、`mpsc`、`Send`/`Sync` | 多线程统计多个文件的词频 | 无直接对应，独立练习 |
| 18 | serde、`Serialize`/`Deserialize`、`serde_json::Value` | 读写与插件兼容的 `watchlist` JSON；加 `--json` 输出 | `store.rs` `to_json`/`parse`；`transfer.rs` |
| 19 | HTTP、Referer、超时、GBK 解码 | 用 `ureq` 或 `reqwest` blocking 拉新浪行情；用 `encoding_rs` 解码 | `sina.rs`；`lib.rs` `fetch_quotes`/`fetch_text` |
| 20 | `clap` 子命令、表格输出、退出码 | 实现 `rstock quote`，支持代码列表、`--json`、错误提示 | `lib.rs` 命令分发；`plugin.toml` 命令声明 |
| 21 | 综合 + 复盘 | 把离线解析和网络请求接起来；用 fixture 做不联网测试 | `tests/refresh.rs` 的 mock 思路 |

**第 3 周交付**：`rstock quote 600519 00700 AAPL XAU` 能输出表格；断网/接口失败时有可读错误。

### 第 4 周：结业项目 + 发布（Day 22–30）

| Day | 做什么 | 产出 |
|---|---|---|
| 22 | 设计 `rstock`：命令、数据模型、错误类型、模块拆分 | `main.rs`/`cli.rs`/`market.rs`/`quote.rs`/`sina.rs`/`store.rs`/`error.rs` 骨架 |
| 23 | 实现 `list`/`add`/`remove`，JSON 持久化到 `~/.rstock/watchlist.json` | 自选股增删查；原子写（临时文件 + rename） |
| 24 | 把 `market.rs` 的规范化规则移植进 `rstock`，补测试 | 代码规范化、市场推断、新浪代码映射 |
| 25 | 批量请求、GBK 解码、报价解析、缓存 | `quote` 主链路跑通；接口失败保留上次缓存 |
| 26 | 输出层：表格、颜色、`--json`、`--no-color` | 终端可读；JSON 可被其它端导入 |
| 27 | 测试：单元 + fixture + CLI 集成 + 错误分支 | `cargo test` 全绿；无网络也能测 |
| 28 | 打磨：`cargo fmt`、`cargo clippy -- -D warnings`、README、LICENSE | 能给别人看的小项目 |
| 29 | 发布：`cargo build --release`、`cargo install --path .` | 本机可执行的 `rstock`；记录二进制体积 |
| 30 | 演示 + 复盘 + 下一步 | 3 分钟 demo；写“30 天学会了什么/还欠什么” |

---

## 4. Java / Kotlin ↔ Rust 对照表

| Java / Kotlin | Rust | 大白话 |
|---|---|---|
| `class` / `data class` | `struct` | 数据 + 方法；没有继承，优先组合 |
| `interface` | `trait` | 能力契约；可以给任何类型补实现 |
| `enum class` | `enum` | Rust 枚举还能带数据，像 sealed class |
| `null` | `Option<T>` | 有没有值写进类型，编译器逼你处理 |
| `throws` / `try-catch` | `Result<T,E>` + `?` | 失败是返回值，不是异常 |
| GC | ownership + `Drop` | 谁拥有谁释放；编译器查账 |
| `String` | `String` / `&str` | 拥有堆字符串 vs 借看一段字符串 |
| `ArrayList<T>` | `Vec<T>` | 动态数组 |
| `HashMap<K,V>` | `HashMap<K,V>` | 哈希表 |
| `Stream<T>` | `Iterator` | 链式、惰性、零成本抽象 |
| `synchronized` | `Mutex`/`RwLock` + `Arc` | 共享可变状态要显式包起来 |
| Maven / Gradle | Cargo | `pom.xml` → `Cargo.toml` |
| JUnit | `#[test]` | 测试写在同一文件或 `tests/` |
| Lombok `@Data` | `#[derive(...)]` | 自动生成 Clone/Debug/PartialEq |
| `final` | 默认 `let` 不可变 | 想改必须 `mut` |
| try-with-resources | `Drop` | 离开作用域自动释放 |
| `ServiceLoader` / `plugin.xml` | `register_plugin!` / `plugin.toml` | 插件注册与清单 |

### 同一条逻辑，Kotlin 端 vs Rust 端

| 功能 | IDEA 端 Kotlin | Rust 端 |
|---|---|---|
| 报价模型 | `data class StockQuote(...)` | `#[derive(Clone, Debug, PartialEq)] struct Quote {...}` |
| 市场枚举 | `enum class MarketType(val displayName: String)` | `enum Market { ... }` + `impl Market { fn label(...) }` |
| 数字解析 | `getOrNull(index)?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: fallback` | `fields.get(index).map(...).and_then(...).filter(...).unwrap_or(fallback)` |
| 分支 | `when (market) { ... }` | `match market { ... }` |
| 错误处理 | `runCatching { ... }.getOrNull()` | `Option`/`Result` + `?` |
| 代码映射 | `SinaCodeMapper` object | `market.rs` 里的函数 |

---

## 5. 真实代码逐行解读

### 5.1 `Market` 枚举：Rust 的 enum 比 Java 的更“能装”

`src/market.rs:10-47`

```rust
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Market {
    Cn,
    Hk,
    Us,
    Pm,
}

impl Market {
    pub fn as_str(self) -> &'static str {
        match self {
            Market::Cn => "CN",
            Market::Hk => "HK",
            Market::Us => "US",
            Market::Pm => "PM",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_uppercase().as_str() {
            "CN" | "SH" | "SZ" | "A" => Some(Market::Cn),
            "HK" => Some(Market::Hk),
            "US" => Some(Market::Us),
            "PM" | "GOLD" => Some(Market::Pm),
            _ => None,
        }
    }
}
```

大白话：

- `enum Market` 的意思是“这个类型只可能是这四种之一”。Java 的 `enum` 也能做到，但 Rust 的 enum 还能让每个分支带不同数据，像 `sealed class`。
- `#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]` 是让编译器自动生成复制、调试打印、相等比较、哈希。相当于 Java 里手写 `equals/hashCode/toString`，或者用 Lombok。`Copy` 让它像 `int` 一样按值复制，不涉及堆内存。
- `impl Market` 是给这个枚举加方法。Java 是在 `enum` 里面写方法；Rust 把“数据定义”和“方法实现”分开写。
- `as_str(self)` 的参数是 `self`，不是 `&self`。因为 `Market` 是 `Copy`，传进去只是复制一个很小的标签，方法结束后原值还能用。返回 `&'static str` 表示“字符串字面量”，直接放在程序只读区，活到程序结束，不分配堆内存。
- `parse` 返回 `Option<Self>`：要么 `Some(Market::Cn)`，要么 `None`。这比 Java 的 `null` 安全，因为调用方不能假装它一定存在，必须用 `match`、`?`、`unwrap_or` 处理。
- `match` 必须穷尽所有情况。以后加一个 `Market::Jp`，编译器会逼你把所有分支补上；Java 的 `switch` 可能漏 case 走 default。

### 5.2 `num`：没有 `NumberFormatException`，失败就是一个 `None`

`src/quote.rs:32-39`

```rust
fn num(fields: &[&str], index: usize, fallback: f64) -> f64 {
    fields
        .get(index)
        .map(|value| value.trim())
        .and_then(|v| v.parse::<f64>().ok())
        .filter(|v| v.is_finite())
        .unwrap_or(fallback)
}
```

IDEA 端 Kotlin 的对应写法（`SinaQuoteParser.kt:91-92`）：

```kotlin
private fun List<String>.number(index: Int, fallback: Double = 0.0): Double =
    getOrNull(index)?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: fallback
```

大白话：

- `fields: &[&str]` 是“借来的一串字符串切片”。它不拥有这些字符串，只是借看。Java 里传 `List<String>` 也是引用，但有 GC 兜底；Rust 里“借”这件事要写在类型上。
- `fields.get(index)` 返回 `Option<&&str>`，不是抛 `IndexOutOfBoundsException`。没取到就是 `None`。
- `.map(|value| value.trim())`：如果有值，就去空格。
- `.and_then(|v| v.parse::<f64>().ok())`：再尝试解析成 `f64`；`parse` 返回 `Result`，`.ok()` 把它转成 `Option`。解析失败就是 `None`，不是异常。
- `.filter(|v| v.is_finite())`：过滤掉 `NaN`、无穷大。
- `.unwrap_or(fallback)`：前面任何一步失败，就用默认值。
- 整条链翻译成人话：**取第 index 个字段 → 去空格 → 转数字 → 必须是有限数 → 否则用默认值**。每一步失败都不会炸，只是提前变成 `None`。

### 5.3 `impl Plugin`：这就是 `implements Plugin`

`src/lib.rs:37-65`（节选）

```rust
impl Plugin for StockMarket {
    fn run_command(
        &mut self,
        id: &str,
        _ctx: &Invocation,
        _arg: Option<&str>,
    ) -> Result<Option<String>, Error> {
        match id {
            "refresh" => self.command_refresh(),
            "show" => {
                self.reveal();
                Ok(None)
            }
            "add" => self.command_add(),
            "remove" => self.command_remove(),
            other => Err(format!("unknown command {other}").into()),
        }
    }
}
```

大白话：

- `impl Plugin for StockMarket` 就是 Java 的 `class StockMarket implements Plugin`。
- `&mut self` 表示这个方法可以修改插件自己的状态。Java 里就是 `this`，但 Rust 把“能不能改”写进类型：`&self` 只能读，`&mut self` 才能写。
- `_ctx` 前面的下划线表示“我不用这个参数”，编译器不会警告你。`Option<&str>` 表示这个参数可能有、也可能没有；Java 里可能是 `null`，但 Rust 逼你用 `Option` 处理。
- 返回类型 `Result<Option<String>, Error>` 要拆开读：**成功时**给一个 `Option<String>`（可能有提示文本，也可能没有）；**失败时**给一个 `Error`。Java 里通常是 `Optional<String> runCommand(...) throws PluginException`，Rust 把“异常”也变成返回值的一部分。
- `match id` 是命令路由，相当于 `switch (id)`，但 `match` 是表达式，每个分支都返回值。
- `other => Err(format!("unknown command {other}").into())`：`format!` 生成 `String`，`.into()` 把它转成 `Error`，类似 Java 的 `new PluginException(message)`。
- `Ok(None)` 是“成功，但没话要说”；`Err(...)` 是“失败”。没有 `null`，也没有 unchecked exception。

### 5.4 `filter_map`：一行链式，把“解析失败的行”自动跳过

`src/sina.rs:48-65`

```rust
pub fn quote_payloads(text: &str) -> Vec<(String, String)> {
    text.lines()
        .filter_map(|line| {
            let line = line.trim();
            let rest = line.strip_prefix("var hq_str_")?;
            let (code, payload) = rest.split_once('=')?;
            if code.trim().is_empty() {
                return None;
            }
            let payload = payload
                .trim()
                .trim_start_matches('"')
                .trim_end_matches(';')
                .trim_end_matches('"');
            Some((code.to_string(), payload.to_string()))
        })
        .collect()
}
```

大白话：

- `text.lines()` 按行切；`filter_map` 是“map + filter”二合一：闭包返回 `Some` 就保留，返回 `None` 就丢掉。
- `strip_prefix("var hq_str_")?`：如果这行不是以这个前缀开头，`?` 立刻让闭包返回 `None`，这一行就跳过。这里的 `?` 是 `Option` 的 `?`，不是 `Result` 的 `?`。
- `split_once('=')?`：找不到等号也跳过。
- 最后 `to_string()` 是因为返回的 `Vec` 要比输入的 `text` 活得久，必须自己拥有字符串。如果返回 `&str`，就要写生命周期，绑定到输入文本。
- Java 里你会写 `for` 循环 + `if` + `continue`，或者 `Stream` + `Optional`；Rust 用一个闭包和两个 `?` 就把“跳过坏行”说清楚了。

### 5.5 `retain`：就是 `removeIf`

`src/lib.rs:157-159`

```rust
let mut items = store::load()?;
let before = items.len();
items.retain(|item| !(item.market == market.as_str() && item.symbol == symbol));
```

大白话：

- `retain` 保留闭包返回 `true` 的元素，等价于 Java 的 `removeIf(item -> !(...))`。
- 闭包借看每个 `item`，不能在里面把整个 `items` 改掉。Rust 在编译期就阻止“遍历时修改集合”这类问题，不需要 `ConcurrentModificationException`。

---

## 6. 结业项目：`rstock`

### 目标

写一个命令行小工具，能管理自选股、拉取行情、输出表格或 JSON，并且与当前插件的 `watchlist` 格式兼容。

### 命令

```sh
rstock list
rstock add 600519 --name 贵州茅台
rstock remove 600519
rstock quote 600519 00700 AAPL XAU
rstock quote --json
rstock export --output watchlist.json
```

### 数据格式（与插件一致）

`~/.rstock/watchlist.json`

```json
{
  "version": 1,
  "items": [
    { "market": "CN", "symbol": "600519", "name": "贵州茅台" },
    { "market": "HK", "symbol": "00700", "name": "腾讯控股" }
  ]
}
```

### 模块拆分

```text
rstock/
├─ Cargo.toml
├─ src/
│  ├─ main.rs      // clap 解析 + 命令分发
│  ├─ cli.rs       // 参数结构
│  ├─ market.rs    // Market 枚举、规范化、新浪代码
│  ├─ quote.rs     // Quote 结构 + 字段解析
│  ├─ sina.rs      // URL、GBK、响应切分
│  ├─ store.rs     // watchlist JSON 读写
│  └─ error.rs     // RstockError + From 转换
└─ tests/
   └─ fixtures/quotes.gbk
```

### 依赖

- `clap`（derive 特性）：命令行参数和子命令。
- `serde` + `serde_json`：JSON 读写。
- `ureq` 或 `reqwest`（blocking）：HTTP 请求。30 天内先用 blocking，不碰 async。
- `encoding_rs`：GBK 解码，和新浪接口一致。
- 测试可选 `assert_cmd`：验证 CLI 输出。

### 里程碑

1. **离线版**：读 `quotes.gbk`，解析出 `Vec<Quote>`，打印表格。不联网也能测。
2. **存储版**：`list/add/remove`，JSON 落盘，格式与插件兼容。
3. **网络版**：批量请求、Referer、GBK、超时、错误降级。
4. **发布版**：`cargo fmt`、`cargo clippy -- -D warnings`、`cargo test`、`cargo build --release`。

### 和当前插件的关系

- 用同一套市场代码规则，保证 `600519`、`sh600519`、`00700`、`gb_AAPL`、`hf_XAU` 的归类一致。
- 用同一套 `watchlist` JSON，`rstock export` 出来的文件可以直接导入插件。
- 用同一套新浪接口和 GBK 解码，行为一致，方便对照。
- 进阶（30 天后）：把 `market.rs`/`quote.rs` 抽成 `stock-core` crate，让 CLI 和 WASM 插件共用；插件通过 `host::fetch` 取数，CLI 通过 `ureq` 取数，核心只负责纯解析。

---

## 7. 常见坑（Java 开发者专属）

1. **把 Rust 当 Java 写**：想搞类继承、`null`、`throws`。Rust 用组合、`Option`、`Result`，方向不一样。
2. **一遇到借用检查就 `clone()`**：程序能跑，但你没学会所有权。可以先 clone 过关，当天必须回头解释“为什么不能借”。
3. **到处 `unwrap()`**：测试里可以，生产路径尽量 `?`、`unwrap_or`、`ok_or`，把错误交给上层。
4. **过早写生命周期**：大多数函数不用手写 `'a`，编译器能省略。先让编译器提示，再补注解。
5. **上来就 `Rc<RefCell<>>`**：这是共享可变状态的“大锤”。先想清楚是不是单线程、是不是真的需要共享。
6. **不看编译器错误**：Rust 的错误信息是全语言里最好的之一，第一条通常就告诉你哪里错了。
7. **把插件代码整段复制**：插件用 `host::fetch`、`host::storage`，CLI 用 `ureq`、文件系统。要改的是“取数/存储”边界，纯解析逻辑才能复用。
8. **太早碰 async**：30 天内先把 blocking CLI 写顺。async/tokio 留给下一个 30 天。

---

## 8. 30 天验收标准

- 能独立创建 crate，知道 `Cargo.toml`、`src/main.rs`、`src/lib.rs`、`tests/` 各自干什么。
- 能解释清楚：`String` vs `&str`、move vs borrow、`Option` vs `Result`、trait vs interface、`match` vs switch。
- 能写出 `rstock` 的 5 个命令，带测试，`cargo test` 全绿。
- 能读 `lib.rs` 的命令分发和 `fetch_quotes`，不慌；最好能加一个自己的命令。
- 生产路径没有明显 `unwrap()`；`cargo clippy -- -D warnings` 能过。
- 能把自己的小工具讲给别人听，包括数据从哪来、错误怎么处理、为什么要这么拆分模块。

---

## 9. 今天就开始：Day 1

在仓库根目录执行：

```sh
cd /Users/menghuawei/workspace/my-project/extensions
mkdir -p rust-tools
cargo new --vcs none rust-tools/rstock --bin
cd rust-tools/rstock
cargo run
```

把 `src/main.rs` 改成：

```rust
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    println!("rstock 参数: {args:?}");
}
```

再跑：

```sh
cargo run -- quote 600519
cargo fmt
cargo clippy
```

今天要能回答：

- `Vec<String>` 和 Java 的 `List<String>` 像在哪，不像在哪？
- `skip(1)` 为什么要跳过第一个参数？
- `{args:?}` 里的 `:?` 是什么？为什么不是 `{}`？
- `args` 被 `println!` 借用了，还是被移动了？

---

## 10. 参考资料（按优先级）

1. 《The Rust Programming Language》官方书：第 1–10 章、第 13 章、第 16 章。
2. `rustlings`：每天 2–3 道，练手感和编译错误。
3. Rust 标准库文档：`Option`、`Result`、`Iterator`、`Vec`、`HashMap`。
4. `cargo clippy` 的提示：把它当代码审查老师。
5. 本仓库：
   - `openidea-extensions/stock-market/src/market.rs`
   - `openidea-extensions/stock-market/src/quote.rs`
   - `openidea-extensions/stock-market/src/lib.rs`
   - `idea-extensions/stock-market/src/main/kotlin/com/github/stockmarket/data/SinaQuoteParser.kt`

> 学习原则：**每天一行能跑的代码，胜过看十小时视频。**
