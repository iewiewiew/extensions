"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.PriceDetailsPanel = void 0;
const vscode = __importStar(require("vscode"));
const stockDataProvider_1 = require("./stockDataProvider");
/**
 * 行情详情网页视图，用于展示股票详情和图表
 */
class PriceDetailsPanel {
    static currentPanel;
    static viewType = 'priceDetails';
    _panel;
    _disposables = [];
    _item;
    _stockData = null;
    _chartType = 'intraday';
    _dataProvider;
    /**
     * 创建或显示行情详情面板
     */
    static createOrShow(item) {
        const column = vscode.window.activeTextEditor?.viewColumn || vscode.ViewColumn.One;
        // 已有面板时直接显示并更新内容
        if (PriceDetailsPanel.currentPanel) {
            PriceDetailsPanel.currentPanel._panel.reveal(column);
            PriceDetailsPanel.currentPanel._updateItem(item);
            return;
        }
        // 否则创建新面板
        const panel = vscode.window.createWebviewPanel(PriceDetailsPanel.viewType, `${item.symbol} - Price Details`, column, {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: []
        });
        PriceDetailsPanel.currentPanel = new PriceDetailsPanel(panel, item);
    }
    constructor(panel, item) {
        this._panel = panel;
        this._item = item;
        this._dataProvider = stockDataProvider_1.StockDataProvider.getInstance();
        // 设置初始内容
        this._updateContent();
        // 监听面板关闭事件
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
        // 处理网页视图状态变化
        this._panel.onDidChangeViewState(() => {
            if (this._panel.visible) {
                this._refreshData();
            }
        }, null, this._disposables);
        // 处理网页视图发送的自定义消息
        this._panel.webview.onDidReceiveMessage(message => {
            switch (message.command) {
                case 'changeChartType':
                    this._chartType = message.type;
                    this._updateContent();
                    return;
                case 'refresh':
                    this._refreshData();
                    return;
            }
        }, null, this._disposables);
    }
    /**
     * 切换到其他自选股
     */
    _updateItem(item) {
        this._item = item;
        this._panel.title = `${item.symbol} - Price Details`;
        this._refreshData();
    }
    /**
     * 刷新行情数据
     */
    async _refreshData() {
        this._stockData = await this._dataProvider.fetchStockData(this._item.symbol, this._item.marketType);
        this._updateContent();
    }
    /**
     * 更新网页视图的 HTML 内容
     */
    _updateContent() {
        const html = this._getHtmlForWebview();
        this._panel.webview.html = html;
    }
    /**
     * 生成网页视图 HTML
     */
    _getHtmlForWebview() {
        const symbol = this._item.symbol;
        const data = this._stockData;
        // CSS 样式
        const css = `
            <style>
                body {
                    font-family: var(--vscode-font-family);
                    padding: 20px;
                    line-height: 1.6;
                }
                .header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 20px;
                    padding-bottom: 10px;
                    border-bottom: 1px solid var(--vscode-panel-border);
                }
                .symbol-title {
                    font-size: 24px;
                    font-weight: bold;
                }
                .stock-name {
                    font-size: 14px;
                    color: var(--vscode-descriptionForeground);
                }
                .price-section {
                    margin-bottom: 30px;
                }
                .current-price {
                    font-size: 32px;
                    font-weight: bold;
                    margin: 10px 0;
                }
                .price-change {
                    font-size: 18px;
                    margin-left: 10px;
                }
                .positive {
                    color: #00C805;
                }
                .negative {
                    color: #F6465D;
                }
                .neutral {
                    color: var(--vscode-foreground);
                }
                .stats-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
                    gap: 15px;
                    margin-top: 20px;
                }
                .stat-card {
                    background: var(--vscode-textBlock-background);
                    padding: 15px;
                    border-radius: 5px;
                    border: 1px solid var(--vscode-widget-border);
                }
                .stat-label {
                    font-size: 12px;
                    color: var(--vscode-descriptionForeground);
                    text-transform: uppercase;
                }
                .stat-value {
                    font-size: 18px;
                    font-weight: bold;
                    margin-top: 5px;
                }
                .chart-controls {
                    margin: 20px 0;
                    display: flex;
                    gap: 10px;
                }
                .chart-btn {
                    padding: 8px 16px;
                    border: 1px solid var(--vscode-button-border);
                    background: var(--vscode-button-secondaryBackground);
                    color: var(--vscode-button-secondaryForeground);
                    cursor: pointer;
                    border-radius: 3px;
                }
                .chart-btn:hover {
                    background: var(--vscode-button-hoverBackground);
                }
                .chart-btn.active {
                    background: var(--vscode-button-background);
                    color: var(--vscode-button-foreground);
                }
                .chart-container {
                    height: 400px;
                    background: var(--vscode-textBlock-background);
                    border: 1px solid var(--vscode-widget-border);
                    border-radius: 5px;
                    padding: 20px;
                    margin-top: 20px;
                }
                .loading {
                    text-align: center;
                    padding: 40px;
                    color: var(--vscode-descriptionForeground);
                }
                .error {
                    color: var(--vscode-errorForeground);
                    padding: 20px;
                    border: 1px solid var(--vscode-errorBorder);
                    border-radius: 5px;
                }
                .last-updated {
                    font-size: 12px;
                    color: var(--vscode-descriptionForeground);
                    margin-top: 20px;
                }
            </style>
        `;
        // Chart.js CDN 地址
        const scripts = `
            <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
        `;
        // 页面主体内容
        let body = '';
        if (!data) {
            body = `
                <div class="loading">
                    <p>Loading ${symbol} data...</p>
                </div>
            `;
        }
        else {
            const changeClass = data.change >= 0 ? 'positive' : 'negative';
            const changeSign = data.change >= 0 ? '+' : '';
            body = `
                <div class="header">
                    <div>
                        <div class="symbol-title">${symbol}</div>
                        <div class="stock-name">${data.name}</div>
                    </div>
                    <button class="chart-btn" onclick="refreshData()">
                        ↻ Refresh
                    </button>
                </div>

                <div class="price-section">
                    <div class="current-price ${changeClass}">$${data.price.toFixed(2)}</div>
                    <div class="price-change ${changeClass}">
                        ${changeSign}${data.change.toFixed(2)} (${changeSign}${data.changePercent.toFixed(2)}%)
                    </div>
                </div>

                <div class="stats-grid">
                    <div class="stat-card">
                        <div class="stat-label">Open</div>
                        <div class="stat-value">$${data.open.toFixed(2)}</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-label">High</div>
                        <div class="stat-value">$${data.high.toFixed(2)}</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-label">Low</div>
                        <div class="stat-value">$${data.low.toFixed(2)}</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-label">Previous Close</div>
                        <div class="stat-value">$${data.previousClose.toFixed(2)}</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-label">Volume</div>
                        <div class="stat-value">${this.formatNumber(data.volume)}</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-label">Market Cap</div>
                        <div class="stat-value">$${this.formatNumber(data.marketCap || 0)}</div>
                    </div>
                </div>

                <div class="chart-controls">
                    <button class="chart-btn ${this._chartType === 'intraday' ? 'active' : ''}" 
                            onclick="changeChartType('intraday')">Intraday</button>
                    <button class="chart-btn ${this._chartType === 'daily' ? 'active' : ''}" 
                            onclick="changeChartType('daily')">Daily</button>
                    <button class="chart-btn ${this._chartType === 'weekly' ? 'active' : ''}" 
                            onclick="changeChartType('weekly')">Weekly</button>
                    <button class="chart-btn ${this._chartType === 'monthly' ? 'active' : ''}" 
                            onclick="changeChartType('monthly')">Monthly</button>
                </div>

                <div class="chart-container">
                    <canvas id="priceChart"></canvas>
                </div>

                <div class="last-updated">
                    Last updated: ${data.timestamp?.toLocaleString()}
                </div>

                <script>
                    // 初始化图表
                    const ctx = document.getElementById('priceChart').getContext('2d');
                    const chartData = ${this.generateChartData(this._chartType)};
                    
                    const priceChart = new Chart(ctx, {
                        type: 'line',
                        data: chartData,
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            interaction: {
                                intersect: false,
                                mode: 'index'
                            },
                            plugins: {
                                tooltip: {
                                    callbacks: {
                                        label: function(context) {
                                            return '$' + context.parsed.y.toFixed(2);
                                        }
                                    }
                                }
                            },
                            scales: {
                                y: {
                                    ticks: {
                                        callback: function(value) {
                                            return '$' + value.toFixed(2);
                                        }
                                    }
                                }
                            }
                        }
                    });

                    function changeChartType(type) {
                        // 更新按钮状态
                        document.querySelectorAll('.chart-btn').forEach(btn => {
                            btn.classList.remove('active');
                        });
                        event.target.classList.add('active');
                        
                        // 向扩展发送消息
                        const vscode = acquireVsCodeApi();
                        vscode.postMessage({
                            command: 'changeChartType',
                            type: type
                        });
                    }

                    function refreshData() {
                        const vscode = acquireVsCodeApi();
                        vscode.postMessage({
                            command: 'refresh'
                        });
                    }
                <\/script>
            `;
        }
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${symbol} - Price Details</title>
    ${css}
    ${scripts}
</head>
<body>
    ${body}
</body>
</html>`;
    }
    /**
     * 根据图表类型生成示例数据
     */
    generateChartData(chartType) {
        // 正式环境应从接口获取历史数据
        // 当前演示使用随机数据
        let labels = [];
        let dataPoints = [];
        const basePrice = this._stockData?.price || 100;
        switch (chartType) {
            case 'intraday':
                // 生成一天的小时数据
                for (let i = 9; i <= 16; i++) {
                    labels.push(`${i}:00`);
                    dataPoints.push(basePrice * (1 + (Math.random() - 0.5) * 0.02));
                }
                break;
            case 'daily':
                // 生成近一个月的日线数据
                const today = new Date();
                for (let i = 30; i >= 0; i--) {
                    const date = new Date(today);
                    date.setDate(date.getDate() - i);
                    labels.push(date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
                    dataPoints.push(basePrice * (1 + (Math.random() - 0.5) * 0.1));
                }
                break;
            case 'weekly':
                // 生成近一年的周线数据
                for (let i = 52; i >= 0; i--) {
                    labels.push(`Week ${52 - i}`);
                    dataPoints.push(basePrice * (1 + (Math.random() - 0.5) * 0.15));
                }
                break;
            case 'monthly':
                // 生成近五年的月线数据
                const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                for (let year = 5; year >= 0; year--) {
                    months.forEach(month => {
                        labels.push(`${month} ${2026 - year}`);
                        dataPoints.push(basePrice * (1 + (Math.random() - 0.5) * 0.2));
                    });
                }
                break;
        }
        const color = dataPoints[dataPoints.length - 1] > dataPoints[0] ? '#00C805' : '#F6465D';
        return {
            labels: labels,
            datasets: [{
                    label: 'Price',
                    data: dataPoints,
                    borderColor: color,
                    backgroundColor: color + '20', // 增加透明度
                    tension: 0.4,
                    fill: true
                }]
        };
    }
    /**
     * 格式化较大的数值
     */
    formatNumber(num) {
        if (num >= 1e9) {
            return (num / 1e9).toFixed(2) + 'B';
        }
        else if (num >= 1e6) {
            return (num / 1e6).toFixed(2) + 'M';
        }
        else if (num >= 1e3) {
            return (num / 1e3).toFixed(2) + 'K';
        }
        return num.toString();
    }
    /**
     * 释放面板资源
     */
    dispose() {
        PriceDetailsPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const disposable = this._disposables.pop();
            if (disposable) {
                disposable.dispose();
            }
        }
    }
}
exports.PriceDetailsPanel = PriceDetailsPanel;
//# sourceMappingURL=priceDetailsPanel.js.map