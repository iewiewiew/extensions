"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDisplayLabel = getDisplayLabel;
exports.formatPrice = formatPrice;
exports.formatChange = formatChange;
exports.formatChangePercent = formatChangePercent;
exports.formatStatusBarText = formatStatusBarText;
exports.formatSinaDisplayCode = formatSinaDisplayCode;
exports.createStockTooltipMarkdown = createStockTooltipMarkdown;
/**
 * 获取状态栏显示的简称
 * 优先使用自定义简称，否则截取名称前两个字符
 */
function getDisplayLabel(item) {
    if (item.label?.trim()) {
        return item.label.trim();
    }
    if (!item.name) {
        return item.symbol.substring(0, 2);
    }
    return item.name.substring(0, 2);
}
/**
 * 根据价格大小使用合适的小数位数
 */
function formatPrice(price, unit, symbol) {
    if (unit === '元/克') {
        const upper = (symbol || '').toUpperCase();
        const digits = upper === 'XAG' || upper === 'SI' ? 2 : 3;
        return price.toFixed(digits);
    }
    if (price >= 1000) {
        return price.toFixed(4);
    }
    if (price >= 100) {
        return price.toFixed(3);
    }
    if (price >= 10) {
        return price.toFixed(3);
    }
    return price.toFixed(3);
}
/**
 * 格式化悬浮提示中的涨跌额
 */
function formatChange(change) {
    const abs = Math.abs(change);
    if (abs >= 100) {
        return change.toFixed(2);
    }
    if (abs >= 1) {
        return change.toFixed(2);
    }
    if (abs >= 0.01) {
        return change.toFixed(2);
    }
    return change.toFixed(3);
}
/**
 * 格式化涨跌幅，非零值始终带正负号
 */
function formatChangePercent(changePercent) {
    const sign = changePercent > 0 ? '+' : '';
    return `${sign}${changePercent.toFixed(2)}%`;
}
/**
 * 生成状态栏文本：`红利:1.410 -0.42%`
 */
function formatStatusBarText(item, data) {
    const label = getDisplayLabel(item);
    if (!data) {
        return `${label}: --`;
    }
    const price = formatPrice(data.price, data.unit, item.symbol);
    const changePercent = formatChangePercent(data.changePercent);
    let text = `${label}:${price} ${changePercent}`;
    if (item.showTemperature && data.amplitude !== undefined && data.amplitude > 0) {
        text += ` 🌡${data.amplitude.toFixed(2)}%`;
    }
    return text;
}
/**
 * 生成悬浮提示标题中显示的新浪格式代码
 */
function formatSinaDisplayCode(symbol, marketType) {
    const clean = symbol.replace(/^(sh|sz|hk|gb_|hf_)/i, '').toLowerCase();
    switch (marketType) {
        case 'CN':
            if (clean === '000001' || clean.startsWith('6') || clean.startsWith('5') || clean.startsWith('688')) {
                return `sh${clean}`;
            }
            return `sz${clean}`;
        case 'HK':
            return `hk${symbol.replace(/^(sh|sz|hk|gb_|hf_)/i, '').replace(/\D/g, '').padStart(5, '0')}`;
        case 'US':
            return `gb_${clean}`;
        case 'PM':
            return `hf_${clean}`;
        default:
            return clean;
    }
}
/**
 * 按照参考布局生成悬浮提示
 */
function createStockTooltipMarkdown(item, data) {
    if (!data) {
        return `**${item.name}** (\`${item.symbol}\`)\n\n加载中...`;
    }
    const displayCode = formatSinaDisplayCode(item.symbol, item.marketType);
    const fullName = data.name || item.name;
    const changeStr = formatChange(data.change);
    const changePercentStr = formatChangePercent(data.changePercent);
    const unit = data.unit ? ` ${data.unit}` : '';
    const lines = [
        `**【${displayCode} ${fullName}】Trends 行情**`,
        '',
        `| | |`,
        `|:---|:---|`,
        `| **现价：** ${formatPrice(data.price, data.unit, item.symbol)}${unit} | **C% 百分：** ${changePercentStr} |`,
        `| **C 涨跌：** ${changeStr} | |`,
        `| **T 最高：** ${formatPrice(data.high, data.unit, item.symbol)}${unit} | **L 最低：** ${formatPrice(data.low, data.unit, item.symbol)}${unit} |`,
        `| **O 今开：** ${formatPrice(data.open, data.unit, item.symbol)}${unit} | **YC 昨收：** ${formatPrice(data.previousClose, data.unit, item.symbol)}${unit} |`,
    ];
    return lines.join('\n');
}
//# sourceMappingURL=stockFormat.js.map