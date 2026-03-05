[TOC]

<h1 align="center">VSCode插件开发文档</h1>



## 初始化项目

Yeoman + VSCode 插件生成器（用于快速初始化插件项目）  
npm install -g yo generator-code  

输出 Yeoman 版本  
yo --version    

输出 VSCode 版本      
code --version  

确认 generator-code 已安装  
npm list -g generator-code

创建插件项目骨架，安装提示完成初始化  
yo code

初始化项目结构
```
stock-market/
├── .vscode/           # 调试配置目录
│   ├── launch.json    # 调试启动配置
│   └── tasks.json     # 构建任务配置
├── src/
│   └── extension.ts   # 插件入口文件（核心逻辑）
├── package.json       # 插件配置（命令、依赖、权限等）
├── tsconfig.json      # TypeScript 编译配置
└── README.md          # 插件说明文档
```

安装依赖  
cd vscode-extensions/stock-market  
npm install



## 开发调试

编译
npm run compile

实时编译
npm run watch

调试
在 VSCode 中切换到 stock-market/src/extension.ts，按：Fn + F5



## 打包插件

前提：安装打包所需依赖  
npm install -g @vscode/vsce  
vsce package  

如何安装插件
1. Cmd+Shift+P 打开命令面板。
2. 在命令面板的输入框中，键入 Install from VSIX。
3. 在弹出的窗口中，找到并选择的 .vsix 文件即可开始安装。（需要先卸载再安装）

踩坑：构建成功但是没有展示插件图标
解决：自定义布局，改为展示 Status Bar

插件配置地址（Cmd+Shift+P 打开命令面板，输入以下地址可以打开 json）
/Users/menghuawei/Library/Application\ Support/Code/User/settings.json

## 发布插件

如何将 vscode 插件发布到 https://marketplace.visualstudio.com/vs?
1. 核心流程：注册微软 / Azure 账号 → 配置 package.json → 本地打包验证 → vsce 登录 → 发布插件；
2. 关键校验：publisher 和发布者 ID 一致、插件名称唯一、无功能错误；
3. 版本管理：迭代时用 vsce publish patch/minor/major 自动升级版本，无需手动修改 package.json。

步骤 1：注册 Microsoft 账户 & Azure DevOps 组织
1. 注册 Microsoft 账户：https://account.microsoft.com/
2. 创建 Azure DevOps 组织：https://dev.azure.com/
3. 获取发布者 ID：https://marketplace.visualstudio.com/manage

步骤 2：安装发布工具  
全局安装 vsce  
npm install -g @vscode/vsce

步骤 3：配置插件 package.json（关键）

步骤 4：登录 vsce（关联发布者 ID）
登录命令（首次登录会跳转到浏览器授权）
vsce login your-publisher-id

步骤 5：发布插件  
执行发布命令（自动上传并提交审核）  
vsce publish

步骤 6：查看发布状态
1. 访问 https://marketplace.visualstudio.com/manage/publishers/your-publisher-id；
2. 可看到插件的「发布状态」（审核通常几分钟内完成，无需人工审核）；
3. 审核通过后，插件会出现在 https://marketplace.visualstudio.com/items?itemName=your-publisher-id.stock-market。



## 知识碎片

stockbar：https://github.com/Chef5/stock-bar

开发一个股市行情的 Vscode 插件，调用新浪财经接口：http://hq.sinajs.cn/list=${code}
