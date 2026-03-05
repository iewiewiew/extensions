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
exports.StatusBarWatchlist = void 0;
const vscode = __importStar(require("vscode"));
const stockDataProvider_1 = require("./stockDataProvider");
const stockFormat_1 = require("./stockFormat");
/**
 * 状态栏自选股，每个标的对应一个独立状态栏项目
 * 格式：`红利:1.410 -0.42%`，点击后打开操作菜单
 */
class StatusBarWatchlist {
    dataProvider;
    watchlist = [];
    stockDataCache = new Map();
    statusBarItems = new Map();
    iconItem;
    emptyItem;
    configListener;
    isFetching = false;
    constructor() {
        this.dataProvider = stockDataProvider_1.StockDataProvider.getInstance();
        this.emptyItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
        this.emptyItem.name = 'Stock Market Watchlist';
        this.emptyItem.command = 'stock-market.openStatusBarMenu';
        this.configListener = vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('stockMarket.watchlist') ||
                e.affectsConfiguration('stockMarket.showChangePercent')) {
                void this.refresh();
            }
        });
        void this.initialize();
    }
    async initialize() {
        await this.loadWatchlist();
        await this.fetchStockData();
        this.updateDisplay();
    }
    dispose() {
        this.configListener.dispose();
        this.emptyItem.dispose();
        this.statusBarItems.forEach(item => item.dispose());
        this.statusBarItems.clear();
        if (this.iconItem) {
            this.iconItem.dispose();
        }
    }
    async refresh() {
        await this.loadWatchlist();
        await this.fetchStockData();
        this.updateDisplay();
    }
    async loadWatchlist() {
        try {
            const config = vscode.workspace.getConfiguration('stockMarket');
            this.watchlist = config.get('watchlist', []);
        }
        catch (error) {
            console.error('[StatusBar] Error loading watchlist:', error);
            this.watchlist = [];
        }
    }
    async fetchStockData() {
        if (this.watchlist.length === 0) {
            this.stockDataCache.clear();
            return;
        }
        if (this.isFetching) {
            return;
        }
        this.isFetching = true;
        try {
            const dataMap = await this.dataProvider.fetchMultipleStocks(this.watchlist);
            dataMap.forEach((data, symbol) => {
                this.stockDataCache.set(symbol, data);
            });
        }
        catch (error) {
            console.error('[StatusBar] Error fetching data:', error);
        }
        finally {
            this.isFetching = false;
        }
    }
    updateDisplay() {
        if (this.watchlist.length === 0) {
            this.emptyItem.text = '$(graph) 添加自选股';
            this.emptyItem.tooltip = '暂无自选股，点击添加';
            this.emptyItem.show();
            this.statusBarItems.forEach(item => item.hide());
            if (this.iconItem) {
                this.iconItem.hide();
            }
            return;
        }
        this.emptyItem.hide();
        if (!this.iconItem) {
            this.iconItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 200);
            this.iconItem.name = 'Stock Market';
            this.iconItem.text = '$(graph)';
            this.iconItem.tooltip = '股票行情 · 点击打开菜单';
            this.iconItem.command = 'stock-market.openStatusBarMenu';
        }
        this.iconItem.show();
        this.watchlist.forEach((item, index) => {
            let stockItem = this.statusBarItems.get(item.id);
            if (!stockItem) {
                stockItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100 - index);
                stockItem.name = `Stock: ${item.name}`;
                this.statusBarItems.set(item.id, stockItem);
            }
            stockItem.command = {
                command: 'stock-market.openStatusBarStockMenu',
                title: '管理自选股',
                arguments: [item.id],
            };
            const data = this.stockDataCache.get(item.symbol) ?? null;
            stockItem.text = (0, stockFormat_1.formatStatusBarText)(item, data);
            const tooltip = new vscode.MarkdownString((0, stockFormat_1.createStockTooltipMarkdown)(item, data) + '\n\n---\n*点击股票打开菜单：查看详情 / 刷新行情 / 删除*');
            tooltip.isTrusted = true;
            stockItem.tooltip = tooltip;
            if (data) {
                stockItem.backgroundColor = undefined;
            }
            stockItem.show();
        });
        const currentIds = new Set(this.watchlist.map(item => item.id));
        for (const [id, item] of this.statusBarItems.entries()) {
            if (!currentIds.has(id)) {
                item.dispose();
                this.statusBarItems.delete(id);
            }
        }
    }
}
exports.StatusBarWatchlist = StatusBarWatchlist;
//# sourceMappingURL=statusBarWatchlist.js.map