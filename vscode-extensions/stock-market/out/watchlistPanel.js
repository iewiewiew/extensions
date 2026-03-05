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
exports.WatchlistTreeDataProvider = exports.StockTreeItem = void 0;
const vscode = __importStar(require("vscode"));
const stockDataProvider_1 = require("./stockDataProvider");
const stockFormat_1 = require("./stockFormat");
/**
 * 自选股树形节点
 */
class StockTreeItem extends vscode.TreeItem {
    item;
    stockData;
    showChangePercent;
    constructor(item, stockData, showChangePercent = true) {
        // 使用前校验标的数据
        if (!item || !item.symbol) {
            console.error('[StockTreeItem] Invalid item:', item);
            super('Invalid Stock', vscode.TreeItemCollapsibleState.None);
            return;
        }
        super(item.symbol, vscode.TreeItemCollapsibleState.None);
        this.item = item;
        this.stockData = stockData;
        this.showChangePercent = showChangePercent;
        try {
            this.tooltip = this.createTooltip();
            this.description = this.createDescription();
            this.iconPath = this.getIcon();
            // 点击后显示行情详情
            this.command = {
                command: 'stock-market.showPriceDetails',
                title: 'Show Price Details',
                arguments: [item]
            };
        }
        catch (error) {
            console.error('[StockTreeItem] Error creating item:', error, item);
            // 设置安全的兜底内容
            this.description = 'Error loading data';
            this.tooltip = `Error creating tree item for ${item.symbol}`;
        }
    }
    createTooltip() {
        const markdown = new vscode.MarkdownString((0, stockFormat_1.createStockTooltipMarkdown)(this.item, this.stockData ?? null));
        markdown.isTrusted = true;
        return markdown;
    }
    createDescription() {
        if (!this.stockData) {
            return '加载中...';
        }
        const data = this.stockData;
        const label = (0, stockFormat_1.getDisplayLabel)(this.item);
        const price = (0, stockFormat_1.formatPrice)(data.price, data.unit, this.item.symbol);
        const changePercent = (0, stockFormat_1.formatChangePercent)(data.changePercent);
        if (this.showChangePercent) {
            return `${label}:${price} ${changePercent}`;
        }
        return `${label}:${price} ${data.change >= 0 ? '+' : ''}${(0, stockFormat_1.formatPrice)(data.change, data.unit, this.item.symbol)}`;
    }
    getIcon() {
        if (!this.stockData) {
            return new vscode.ThemeIcon('loading~spin');
        }
        const change = this.stockData.change;
        if (change > 0) {
            return new vscode.ThemeIcon('arrow-up', new vscode.ThemeColor('charts.greenLine'));
        }
        else if (change < 0) {
            return new vscode.ThemeIcon('arrow-down', new vscode.ThemeColor('charts.redLine'));
        }
        else {
            return new vscode.ThemeIcon('dash');
        }
    }
}
exports.StockTreeItem = StockTreeItem;
/**
 * 自选股树形视图数据提供器
 */
class WatchlistTreeDataProvider {
    _onDidChangeTreeData = new vscode.EventEmitter();
    onDidChangeTreeData = this._onDidChangeTreeData.event;
    watchlist = [];
    stockDataCache = new Map();
    dataProvider;
    showChangePercent = true;
    constructor() {
        this.dataProvider = stockDataProvider_1.StockDataProvider.getInstance();
        this.loadWatchlist();
        this.showChangePercent = vscode.workspace.getConfiguration('stockMarket').get('showChangePercent', true);
    }
    /**
     * 刷新整个树形视图
     */
    refresh() {
        this.loadWatchlist();
        this.refreshStockData();
        this._onDidChangeTreeData.fire();
    }
    /**
     * 获取树形节点
     */
    getTreeItem(element) {
        return element;
    }
    /**
     * 获取子节点，根节点没有父节点
     */
    async getChildren(element) {
        if (element) {
            return []; // 单个标的没有子节点
        }
        if (this.watchlist.length === 0) {
            return this.createEmptyWatchlistItem();
        }
        try {
            // 获取所有标的的最新行情
            await this.refreshStockData();
            return this.watchlist.map(item => {
                const stockData = this.stockDataCache.get(item.symbol);
                // 创建树节点前校验标的数据
                if (!item || !item.symbol) {
                    console.error('[Watchlist] Invalid watchlist item:', item);
                    return null;
                }
                return new StockTreeItem(item, stockData, this.showChangePercent);
            }).filter((item) => item !== null); // 过滤空节点
        }
        catch (error) {
            console.error('[Watchlist] Error getting children:', error);
            // 请求失败时返回不含行情数据的节点
            return this.watchlist.map(item => new StockTreeItem(item, null, this.showChangePercent));
        }
    }
    /**
     * 添加标的到自选股
     */
    async addStock(symbol, name, marketType) {
        const id = `${marketType}-${symbol.toUpperCase()}`;
        // 检查标的是否已存在
        if (this.watchlist.some(item => item.id === id)) {
            vscode.window.showWarningMessage(`${symbol} is already in your watchlist!`);
            return;
        }
        const newItem = {
            id,
            symbol: symbol.toUpperCase(),
            name,
            marketType
        };
        this.watchlist.push(newItem);
        await this.saveWatchlist();
        vscode.window.showInformationMessage(`Adding ${symbol} to watchlist...`);
        // 获取初始行情并刷新视图
        try {
            await this.fetchStockData(newItem);
            this._onDidChangeTreeData.fire(); // 立即刷新视图
            vscode.window.showInformationMessage(`${symbol} added to watchlist successfully!`);
        }
        catch (error) {
            console.error(`Failed to fetch data for ${symbol}:`, error);
            vscode.window.showErrorMessage(`Added ${symbol} but failed to fetch data. Will retry on next refresh.`);
            this._onDidChangeTreeData.fire(); // 刷新视图以显示标的
        }
    }
    /**
     * 从自选股中删除标的
     */
    async removeStock(item) {
        const index = this.watchlist.findIndex(watchItem => watchItem.id === item.item.id);
        if (index === -1) {
            return;
        }
        const confirm = await vscode.window.showWarningMessage(`Are you sure you want to remove ${item.item.symbol} from your watchlist?`, { modal: true }, 'Remove');
        if (confirm !== 'Remove') {
            return;
        }
        this.watchlist.splice(index, 1);
        this.stockDataCache.delete(item.item.symbol);
        await this.saveWatchlist();
        this.refresh();
        vscode.window.showInformationMessage(`${item.item.symbol} removed from watchlist!`);
    }
    /**
     * 根据自选股对象删除标的，供状态栏操作使用
     */
    async removeStockByItem(watchlistItem) {
        const index = this.watchlist.findIndex(watchItem => watchItem.id === watchlistItem.id);
        if (index === -1) {
            return;
        }
        const confirm = await vscode.window.showWarningMessage(`确定从自选股中删除 ${watchlistItem.name}（${watchlistItem.symbol}）？`, { modal: true }, '删除');
        if (confirm !== '删除') {
            return;
        }
        this.watchlist.splice(index, 1);
        this.stockDataCache.delete(watchlistItem.symbol);
        await this.saveWatchlist();
        this.refresh();
        vscode.window.showInformationMessage(`已删除 ${watchlistItem.name}`);
    }
    /**
     * 编辑已有标的
     */
    async editStock(item) {
        const newSymbol = await vscode.window.showInputBox({
            prompt: 'Enter stock symbol',
            value: item.item.symbol,
            validateInput: value => {
                if (!value || value.trim() === '') {
                    return 'Symbol cannot be empty';
                }
                return null;
            }
        });
        if (!newSymbol || newSymbol === item.item.symbol) {
            return;
        }
        const newName = await vscode.window.showInputBox({
            prompt: 'Enter stock name',
            value: item.item.name
        });
        // 删除旧记录
        const index = this.watchlist.findIndex(watchItem => watchItem.id === item.item.id);
        if (index !== -1) {
            this.watchlist.splice(index, 1);
            this.stockDataCache.delete(item.item.symbol);
        }
        // 添加更新后的记录
        const updatedItem = {
            id: `${item.item.marketType}-${newSymbol.toUpperCase()}`,
            symbol: newSymbol.toUpperCase(),
            name: newName || item.item.name,
            marketType: item.item.marketType
        };
        this.watchlist.push(updatedItem);
        await this.saveWatchlist();
        await this.fetchStockData(updatedItem);
        this.refresh();
        vscode.window.showInformationMessage(`${newSymbol} updated in watchlist!`);
    }
    /**
     * 获取选中的标的
     */
    getWatchlist() {
        return [...this.watchlist];
    }
    async applyImportedWatchlist(items, replace) {
        const existingIds = new Set(this.watchlist.map(item => item.id));
        let duplicates = 0;
        let added = 0;
        if (replace) {
            this.watchlist = items.map(item => ({ ...item }));
            added = items.length;
        }
        else {
            for (const item of items) {
                if (existingIds.has(item.id)) {
                    duplicates += 1;
                    continue;
                }
                existingIds.add(item.id);
                this.watchlist.push({ ...item });
                added += 1;
            }
        }
        this.stockDataCache.clear();
        await this.saveWatchlist();
        await this.refreshStockData();
        this._onDidChangeTreeData.fire();
        return { added, duplicates };
    }
    /**
     * 根据 ID 查找自选股，供状态栏点击事件使用
     */
    getWatchlistItemById(id) {
        if (!id) {
            return undefined;
        }
        const fromCache = this.watchlist.find(item => item.id === id);
        if (fromCache) {
            return fromCache;
        }
        const config = vscode.workspace.getConfiguration('stockMarket');
        const savedWatchlist = config.get('watchlist', []);
        return savedWatchlist.find(item => item.id === id);
    }
    /**
     * 从持久化配置中加载自选股
     */
    async loadWatchlist() {
        try {
            const config = vscode.workspace.getConfiguration('stockMarket');
            const savedWatchlist = config.get('watchlist', []);
            // 修复存在历史数据问题的自选股
            this.watchlist = savedWatchlist.map(item => {
                let needsFix = false;
                let fixReason = '';
                // 问题一：名称为空或与代码相同
                if (!item.name || item.name === item.symbol) {
                    needsFix = true;
                    fixReason = 'name is empty/same as symbol';
                }
                // 问题二：代码包含中文字符，本应为数字代码
                if (/[\u4e00-\u9fa5]/.test(item.symbol)) {
                    needsFix = true;
                    fixReason = 'symbol contains Chinese characters';
                    console.log(`[Migration] ⚠️  Item "${item.name}" has Chinese in symbol: "${item.symbol}"`);
                    console.log(`[Migration] This will cause API failures. Please remove and re-add this stock with proper numeric code.`);
                }
                // 问题三：名称看起来像代码，即字符很短且全部大写
                if (item.name.length <= 5 && item.name === item.name.toUpperCase() && !/[\u4e00-\u9fa5]/.test(item.name)) {
                    needsFix = true;
                    fixReason = 'name looks like symbol';
                }
                if (needsFix) {
                    console.log(`[Migration] ⚠️  Watchlist item needs fix: ${item.symbol} (${item.name}) - Reason: ${fixReason}`);
                    console.log(`[Migration] Recommendation: Delete this stock and re-add it using the search/add function`);
                }
                return item;
            });
            // 更新配置
            this.showChangePercent = config.get('showChangePercent', true);
            console.log(`[Watchlist] Loaded ${this.watchlist.length} items`);
            // 发现异常数据时显示警告
            const problematicItems = this.watchlist.filter(item => !item.name ||
                item.name === item.symbol ||
                /[\u4e00-\u9fa5]/.test(item.symbol));
            if (problematicItems.length > 0) {
                vscode.window.showWarningMessage(`Found ${problematicItems.length} problematic stock(s) in watchlist. Please delete and re-add them.`, 'OK');
            }
        }
        catch (error) {
            console.error('Error loading watchlist:', error);
            this.watchlist = [];
        }
    }
    /**
     * 将自选股保存到持久化配置
     */
    async saveWatchlist() {
        try {
            const config = vscode.workspace.getConfiguration('stockMarket');
            await config.update('watchlist', this.watchlist, vscode.ConfigurationTarget.Global);
        }
        catch (error) {
            console.error('Error saving watchlist:', error);
            vscode.window.showErrorMessage('Failed to save watchlist');
        }
    }
    /**
     * 刷新所有标的的行情数据
     */
    async refreshStockData() {
        if (this.watchlist.length === 0) {
            console.log('[Watchlist] No stocks to refresh');
            return;
        }
        console.log(`[Watchlist] Refreshing ${this.watchlist.length} stocks...`);
        try {
            const dataMap = await this.dataProvider.fetchMultipleStocks(this.watchlist);
            console.log(`[Watchlist] Received data for ${dataMap.size} stocks`);
            dataMap.forEach((data, symbol) => {
                if (data) {
                    this.stockDataCache.set(symbol, data);
                    console.log(`[Watchlist] Updated ${symbol}: $${data.price}`);
                }
                else {
                    console.warn(`[Watchlist] No data for ${symbol}`);
                }
            });
        }
        catch (error) {
            console.error('[Watchlist] Error refreshing data:', error);
            vscode.window.showWarningMessage('Failed to refresh some stock data');
        }
    }
    /**
     * 获取单个标的的行情数据
     */
    async fetchStockData(item) {
        const data = await this.dataProvider.fetchStockData(item.symbol, item.marketType);
        this.stockDataCache.set(item.symbol, data);
    }
    /**
     * 自选股为空时创建占位节点
     */
    createEmptyWatchlistItem() {
        const emptyItem = new StockTreeItem({
            id: 'empty',
            symbol: '',
            name: 'No stocks in watchlist',
            marketType: 'US'
        }, undefined);
        emptyItem.iconPath = new vscode.ThemeIcon('info');
        emptyItem.command = {
            command: 'stock-market.searchAndAddStock',
            title: 'Add Stock'
        };
        return [emptyItem];
    }
}
exports.WatchlistTreeDataProvider = WatchlistTreeDataProvider;
//# sourceMappingURL=watchlistPanel.js.map