
## 环境准备

Kotlin 是 JetBrains 开发的一门现代编程语言，与 Java 高度兼容，可以直接调用 Java 类库和 IntelliJ Platform API。
主要应用领域：
Android 开发：Kotlin 是 Android 官方推荐语言，也是它最主流的应用场景。
IntelliJ IDEA 插件：JetBrains 官方模板通常使用 Kotlin，开发 IDEA、Android Studio 等 JetBrains IDE 插件很合适。
JVM 后端：可配合 Spring Boot、Ktor 开发 Web 服务、微服务和业务系统。

安装插件： Plugin DevKit

新建项目选择 IDE Plugin，JDK 选择 jbr-17/jrb-21（不能选 jdk-1.8）。



## 项目运行

在 IDEA 运行：在 IDEA 右上角运行配置选择 Run IDE with Plugin，IDEA 会自动打开一个新的测试窗口，在新窗口中选择：View → Tool Windows → MyToolWindow。

终端运行：./gradlew runIde

构建安装包：./gradlew clean buildPlugin

构建产物：build/distributions/stock-market-1.0.0-SNAPSHOT.zip

安装插件：点击左上角，选择 Settings，点击 Plugins，点击设置按钮，选择 Install Plugin from Disk

数据存储：/Users/menghuawei/Library/Application Support/JetBrains/IntelliJIdea2026.2/options/stock-market.xml



## 项目目录与代码结构解读

当前 `idea-extensions/stock-market` 是由 IDEA 的 **IDE Plugin** 向导生成的 IntelliJ Platform 插件骨架，目录结构如下：

```text
stock-market/
├── .run/                              # IDEA 预置的运行/调试配置
│   ├── runIde.run.xml                 # 启动插件开发沙箱
│   ├── runTests.run.xml               # 运行测试
│   └── runVerifications.run.xml       # 运行插件兼容性验证
├── gradle/
│   ├── libs.versions.toml             # 第三方依赖及版本目录
│   └── wrapper/
│       ├── gradle-wrapper.jar         # Gradle Wrapper 启动程序
│       └── gradle-wrapper.properties  # Gradle 发行版及下载配置
├── src/
│   └── main/
│       ├── kotlin/
│       │   ├── MyMessageBundle.kt     # 国际化文案读取工具
│       │   └── MyToolWindowFactory.kt # 示例 Tool Window 入口和界面
│       └── resources/
│           ├── META-INF/
│           │   ├── plugin.xml         # 插件清单及扩展点注册
│           │   └── pluginIcon.svg     # 插件图标
│           └── messages/
│               └── MyMessageBundle.properties # 界面文案
├── .gitignore                         # Git 忽略规则
├── build.gradle.kts                   # Kotlin 和 IntelliJ Platform 构建配置
├── settings.gradle.kts                # 项目名、Gradle 插件和仓库配置
├── gradle.properties                  # Group、版本及 Gradle 行为配置
├── gradlew                            # macOS/Linux Gradle 启动脚本
├── gradlew.bat                        # Windows Gradle 启动脚本
├── README.md                          # 项目说明
└── CHANGELOG.md                       # 版本更新记录
```

调用关系如下：

```text
MyToolWindowFactory.kt
        ↓ MyMessageBundle.message(key)
MyMessageBundle.kt
        ↓ DynamicBundle
MyMessageBundle.properties
```



## 插件运行链路

```text
运行 Run IDE with Plugin 或 ./gradlew runIde
        ↓
Gradle 编译 Kotlin 源码并准备 IDEA Sandbox
        ↓
测试 IDEA 启动并读取 META-INF/plugin.xml
        ↓
注册 MyToolWindow 扩展点
        ↓
用户打开 View → Tool Windows → MyToolWindow
        ↓
实例化 MyToolWindowFactory
        ↓
createToolWindowContent() 创建并展示界面
```
