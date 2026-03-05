# Chrome 测试工具集

测试数据生成、计算器等实用工具。

## 功能

- **测试数据**：身份证、手机号、邮箱、姓名、银行卡、地址、UUID、日期时间、随机字符串；一键生成 / 复制
- **计算器**：加减乘除、±、%、小数点、连续运算

## 安装

1. 打开 `chrome://extensions/`，开启开发者模式
2. 加载已解压的扩展程序 → 选择本目录

打包：

```bash
./package.sh
```

## 结构

```
test-toolkit/
├── manifest.json
├── popup.html / popup.js / popup.css
├── package.sh
└── icons/
    ├── test-icon.svg
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

## 注意

生成数据仅供测试，请勿用于非法用途。
