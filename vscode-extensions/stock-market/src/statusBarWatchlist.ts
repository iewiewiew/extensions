import * as vscode from 'vscode';
import { StockDataProvider, WatchlistItem, StockData } from './stockDataProvider';
import { formatStatusBarText, createStockTooltipMarkdown } from './stockFormat';

/**
 * 状态栏自选股，每个标的对应一个独立状态栏项目
 * 格式：`红利:1.410 -0.42%`，点击后打开操作菜单
 */
export class StatusBarWatchlist implements vscode.Disposable {
    private dataProvider: StockDataProvider;
    private watchlist: WatchlistItem[] = [];
    private stockDataCache: Map<string, StockData | null> = new Map();
    private statusBarItems: Map<string, vscode.StatusBarItem> = new Map();
    private iconItem: vscode.StatusBarItem | undefined;
    private emptyItem: vscode.StatusBarItem;
    private configListener: vscode.Disposable;
    private isFetching = false;

    constructor() {
        this.dataProvider = StockDataProvider.getInstance();

        this.emptyItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Left,
            100
        );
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

    private async initialize(): Promise<void> {
        await this.loadWatchlist();
        await this.fetchStockData();
        this.updateDisplay();
    }

    public dispose(): void {
        this.configListener.dispose();
        this.emptyItem.dispose();
        this.statusBarItems.forEach(item => item.dispose());
        this.statusBarItems.clear();
        if (this.iconItem) {
            this.iconItem.dispose();
        }
    }

    public async refresh(): Promise<void> {
        await this.loadWatchlist();
        await this.fetchStockData();
        this.updateDisplay();
    }

    private async loadWatchlist(): Promise<void> {
        try {
            const config = vscode.workspace.getConfiguration('stockMarket');
            this.watchlist = config.get<WatchlistItem[]>('watchlist', []);
        } catch (error) {
            console.error('[StatusBar] Error loading watchlist:', error);
            this.watchlist = [];
        }
    }

    private async fetchStockData(): Promise<void> {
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
        } catch (error) {
            console.error('[StatusBar] Error fetching data:', error);
        } finally {
            this.isFetching = false;
        }
    }

    private updateDisplay(): void {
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
            this.iconItem = vscode.window.createStatusBarItem(
                vscode.StatusBarAlignment.Left,
                200
            );
            this.iconItem.name = 'Stock Market';
            this.iconItem.text = '$(graph)';
            this.iconItem.tooltip = '股票行情 · 点击打开菜单';
            this.iconItem.command = 'stock-market.openStatusBarMenu';
        }
        this.iconItem.show();

        this.watchlist.forEach((item, index) => {
            let stockItem = this.statusBarItems.get(item.id);

            if (!stockItem) {
                stockItem = vscode.window.createStatusBarItem(
                    vscode.StatusBarAlignment.Left,
                    100 - index
                );
                stockItem.name = `Stock: ${item.name}`;
                this.statusBarItems.set(item.id, stockItem);
            }

            stockItem.command = {
                command: 'stock-market.openStatusBarStockMenu',
                title: '管理自选股',
                arguments: [item.id],
            };

            const data = this.stockDataCache.get(item.symbol) ?? null;
            stockItem.text = formatStatusBarText(item, data);

            const tooltip = new vscode.MarkdownString(
                createStockTooltipMarkdown(item, data) + '\n\n---\n*点击股票打开菜单：查看详情 / 刷新行情 / 删除*'
            );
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
