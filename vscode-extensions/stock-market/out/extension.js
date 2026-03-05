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
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const os = __importStar(require("os"));
const watchlistPanel_1 = require("./watchlistPanel");
const priceDetailsPanel_1 = require("./priceDetailsPanel");
const statusBarWatchlist_1 = require("./statusBarWatchlist");
const stockSearchService_1 = require("./stockSearchService");
const watchlistTransfer_1 = require("./watchlistTransfer");
const DEFAULT_WATCHLIST = [
    { id: 'CN-000001', symbol: '000001', name: '上证指数', label: 'UP', marketType: 'CN', showTemperature: true },
    { id: 'CN-515450', symbol: '515450', name: '红利低波50ETF南方', label: '红利', marketType: 'CN' },
];
let watchlistProvider;
let refreshTimer;
let statusBarWatchlist;
function activate(context) {
    console.log('Stock Market extension is now active!');
    globalContext = context;
    ensureDefaultWatchlist(context);
    watchlistProvider = new watchlistPanel_1.WatchlistTreeDataProvider();
    // 注册自选股树形数据提供器，供 package.json 中声明的视图使用
    const disposable = vscode.window.registerTreeDataProvider('stockMarketWatchlist', watchlistProvider);
    context.subscriptions.push(disposable);
    // 注册插件命令
    // 注册刷新命令
    const refreshCommand = vscode.commands.registerCommand('stock-market.refreshWatchlist', () => {
        watchlistProvider.refresh();
        statusBarWatchlist?.refresh();
    });
    // 注册搜索并添加股票命令
    const searchAndAddStockCommand = vscode.commands.registerCommand('stock-market.searchAndAddStock', async () => {
        const searchService = stockSearchService_1.StockSearchService.getInstance();
        // 显示搜索框
        const result = await searchService.showSearchBox();
        if (!result) {
            return;
        }
        // 添加到自选股
        await watchlistProvider.addStock(result.symbol, result.name, result.marketType);
    });
    // 注册删除股票命令
    const removeStockCommand = vscode.commands.registerCommand('stock-market.removeStock', async (item) => {
        if (!item) {
            // 未传入标的时，提示用户先在树形视图中选择
            vscode.window.showErrorMessage('Please select a stock to remove');
            return;
        }
        // 校验标的数据结构
        try {
            await watchlistProvider.removeStock(item);
        }
        catch (error) {
            console.error('[Remove Stock] Error:', error);
            vscode.window.showErrorMessage(`Failed to remove stock: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    });
    // 注册编辑股票命令
    const editStockCommand = vscode.commands.registerCommand('stock-market.editStock', async (item) => {
        if (!item) {
            vscode.window.showErrorMessage('Please select a stock to edit');
            return;
        }
        // 校验标的数据结构
        try {
            await watchlistProvider.editStock(item);
        }
        catch (error) {
            console.error('[Edit Stock] Error:', error);
            vscode.window.showErrorMessage(`Failed to edit stock: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    });
    // 注册行情详情命令
    const showPriceDetailsCommand = vscode.commands.registerCommand('stock-market.showPriceDetails', (item) => {
        if (!item) {
            vscode.window.showErrorMessage('Please select a stock to view details');
            return;
        }
        try {
            // 兼容树节点和自选股对象两种参数结构
            const watchlistItem = item.item ? item.item : item;
            if (!watchlistItem || !watchlistItem.symbol) {
                console.error('[Show Details] Invalid watchlist item:', item);
                vscode.window.showErrorMessage('Invalid stock data');
                return;
            }
            priceDetailsPanel_1.PriceDetailsPanel.createOrShow(watchlistItem);
        }
        catch (error) {
            console.error('[Show Details] Error:', error);
            vscode.window.showErrorMessage(`Failed to show details: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    });
    // 点击状态栏标的后显示操作菜单
    // Cursor/VS Code 通知通常会隐藏第三个及后续按钮，因此使用快速选择菜单
    const openStatusBarStockMenuCommand = vscode.commands.registerCommand('stock-market.openStatusBarStockMenu', async (stockId) => {
        try {
            const watchlistItem = watchlistProvider.getWatchlistItemById(stockId ?? '');
            if (!watchlistItem) {
                console.error('[StatusBar Menu] Stock not found for id:', stockId);
                vscode.window.showErrorMessage('无法识别股票，请重新加载窗口（Cmd+Shift+P → Reload Window）后再试');
                return;
            }
            const displayLabel = watchlistItem.label?.trim() || watchlistItem.name;
            const choice = await vscode.window.showQuickPick([
                { label: '$(info) 查看详情', action: 'details' },
                { label: '$(refresh) 刷新行情', action: 'refresh' },
                { label: '$(trash) 删除', description: '从自选股中移除', action: 'remove' },
            ], {
                title: `【${displayLabel}】${watchlistItem.name} (${watchlistItem.symbol})`,
                placeHolder: '选择操作',
            });
            if (!choice) {
                return;
            }
            switch (choice.action) {
                case 'details':
                    priceDetailsPanel_1.PriceDetailsPanel.createOrShow(watchlistItem);
                    break;
                case 'refresh':
                    await statusBarWatchlist?.refresh();
                    vscode.window.showInformationMessage(`${watchlistItem.name} 已刷新`);
                    break;
                case 'remove':
                    await watchlistProvider.removeStockByItem(watchlistItem);
                    break;
            }
        }
        catch (error) {
            console.error('[StatusBar Menu] Error:', error);
            vscode.window.showErrorMessage(`操作失败: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    });
    // 注册切换面板命令
    const togglePanelCommand = vscode.commands.registerCommand('stock-market.togglePanel', () => {
        vscode.commands.executeCommand('workbench.view.extension.stock-market-container');
    });
    const importWatchlistCommand = vscode.commands.registerCommand('stock-market.importWatchlist', async () => {
        const selected = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: false,
            filters: { '自选股 JSON': ['json'] },
        });
        if (!selected?.[0]) {
            return;
        }
        try {
            const bytes = await vscode.workspace.fs.readFile(selected[0]);
            if (bytes.byteLength > 1024 * 1024) {
                throw new Error('文件不能超过 1 MB');
            }
            const parsed = (0, watchlistTransfer_1.parseWatchlistTransfer)(JSON.parse(Buffer.from(bytes).toString('utf8')));
            const choice = await vscode.window.showInformationMessage(`读取到 ${parsed.watchlist.length} 支自选股`, { modal: true }, '合并', '替换');
            if (!choice) {
                return;
            }
            const result = await watchlistProvider.applyImportedWatchlist(parsed.watchlist, choice === '替换');
            await statusBarWatchlist?.refresh();
            const skipped = parsed.invalidCount + parsed.duplicateCount + parsed.truncatedCount + result.duplicates;
            vscode.window.showInformationMessage(`已导入 ${result.added} 支${skipped ? `，跳过 ${skipped} 支` : ''}`);
        }
        catch (error) {
            vscode.window.showErrorMessage(`导入失败：${error instanceof Error ? error.message : '文件格式无效'}`);
        }
    });
    const exportWatchlistCommand = vscode.commands.registerCommand('stock-market.exportWatchlist', async () => {
        const watchlist = watchlistProvider.getWatchlist();
        if (watchlist.length === 0) {
            vscode.window.showWarningMessage('暂无自选股可导出');
            return;
        }
        const date = new Date().toISOString().slice(0, 10);
        const target = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(`${os.homedir()}/stock-watchlist-${date}.json`),
            filters: { '自选股 JSON': ['json'] },
        });
        if (!target) {
            return;
        }
        try {
            const payload = (0, watchlistTransfer_1.createWatchlistTransfer)(watchlist);
            await vscode.workspace.fs.writeFile(target, Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, 'utf8'));
            vscode.window.showInformationMessage(`已导出 ${payload.watchlist.length} 支自选股`);
        }
        catch (error) {
            vscode.window.showErrorMessage(`导出失败：${error instanceof Error ? error.message : '无法写入文件'}`);
        }
    });
    const openStatusBarMenuCommand = vscode.commands.registerCommand('stock-market.openStatusBarMenu', async () => {
        const choice = await vscode.window.showQuickPick([
            { label: '$(search) 搜索添加', command: 'stock-market.searchAndAddStock' },
            { label: '$(cloud-download) 导入自选股', command: 'stock-market.importWatchlist' },
            { label: '$(cloud-upload) 导出自选股', command: 'stock-market.exportWatchlist' },
            { label: '$(refresh) 刷新行情', command: 'stock-market.refreshWatchlist' },
        ], { title: '股票行情' });
        if (choice) {
            await vscode.commands.executeCommand(choice.command);
        }
    });
    // 统一托管所有可释放资源
    context.subscriptions.push(refreshCommand, searchAndAddStockCommand, removeStockCommand, editStockCommand, showPriceDetailsCommand, openStatusBarStockMenuCommand, togglePanelCommand, importWatchlistCommand, exportWatchlistCommand, openStatusBarMenuCommand);
    // 设置自动刷新
    setupAutoRefresh(context);
    // 初始化状态栏自选股
    statusBarWatchlist = new statusBarWatchlist_1.StatusBarWatchlist();
    context.subscriptions.push(statusBarWatchlist);
    // 首次刷新
    watchlistProvider.refresh();
}
/**
 * 首次安装时写入默认自选股，确保状态栏能够展示示例行情
 */
function ensureDefaultWatchlist(context) {
    if (context.globalState.get('watchlistSeeded')) {
        return;
    }
    const config = vscode.workspace.getConfiguration('stockMarket');
    const watchlist = config.get('watchlist', []);
    if (watchlist.length === 0) {
        void config.update('watchlist', DEFAULT_WATCHLIST, vscode.ConfigurationTarget.Global);
    }
    void context.globalState.update('watchlistSeeded', true);
}
/**
 * 根据用户配置设置自动刷新定时器
 */
function setupAutoRefresh(context) {
    const config = vscode.workspace.getConfiguration('stockMarket');
    const autoRefresh = config.get('autoRefresh', true);
    const refreshInterval = config.get('refreshInterval', 5) * 1000; // 转换为毫秒
    if (!autoRefresh) {
        return;
    }
    // 清理已有定时器
    if (refreshTimer) {
        clearInterval(refreshTimer);
    }
    // 创建新定时器
    refreshTimer = setInterval(() => {
        if (watchlistProvider) {
            watchlistProvider.refresh();
        }
        if (statusBarWatchlist) {
            statusBarWatchlist.refresh();
        }
    }, refreshInterval);
    // 注册定时器清理逻辑
    context.subscriptions.push({
        dispose: () => {
            if (refreshTimer) {
                clearInterval(refreshTimer);
                refreshTimer = undefined;
            }
        }
    });
    console.log(`Auto-refresh enabled with interval: ${refreshInterval / 1000} seconds`);
}
// 保存扩展上下文，供配置变更处理使用
let globalContext;
// 监听配置变更
vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('stockMarket') && globalContext) {
        setupAutoRefresh(globalContext);
    }
});
function deactivate() {
    if (refreshTimer) {
        clearInterval(refreshTimer);
        refreshTimer = undefined;
    }
    if (statusBarWatchlist) {
        statusBarWatchlist.dispose();
        statusBarWatchlist = undefined;
    }
}
//# sourceMappingURL=extension.js.map