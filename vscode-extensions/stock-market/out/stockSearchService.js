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
exports.StockSearchService = void 0;
const vscode = __importStar(require("vscode"));
const http = __importStar(require("http"));
const buffer_1 = require("buffer");
const iconv = __importStar(require("iconv-lite"));
const stockDataProvider_1 = require("./stockDataProvider");
const STOCK_DATABASE = [
    { symbol: 'AAPL', name: 'Apple Inc.', nameEn: 'Apple Inc.', marketType: 'US', sinaCode: 'gb_aapl', marketLabel: '美股' },
    { symbol: 'MSFT', name: 'Microsoft Corporation', nameEn: 'Microsoft Corporation', marketType: 'US', sinaCode: 'gb_msft', marketLabel: '美股' },
    { symbol: '0700', name: '腾讯控股', nameEn: 'Tencent Holdings Ltd.', marketType: 'HK', sinaCode: 'hk00700', marketLabel: '港股' },
    { symbol: '9988', name: '阿里巴巴', nameEn: 'Alibaba Group Holding Ltd.', marketType: 'HK', sinaCode: 'hk09988', marketLabel: '港股' },
    { symbol: '0941', name: '中国移动', nameEn: 'China Mobile Limited', marketType: 'HK', sinaCode: 'hk00941', marketLabel: '港股' },
    { symbol: '600519', name: '贵州茅台', nameEn: 'Kweichow Moutai', marketType: 'CN', sinaCode: 'sh600519', marketLabel: 'A股' },
    { symbol: '601166', name: '兴业银行', nameEn: 'Industrial Bank', marketType: 'CN', sinaCode: 'sh601166', marketLabel: 'A股' },
    { symbol: '600900', name: '长江电力', nameEn: 'Yangtze Power', marketType: 'CN', sinaCode: 'sh600900', marketLabel: 'A股' },
    { symbol: '000582', name: '北部湾港', nameEn: 'Beibu Gulf Port', marketType: 'CN', sinaCode: 'sz000582', marketLabel: 'A股' },
    { symbol: '515450', name: '红利低波50ETF南方', nameEn: 'Dividend Low Vol 50 ETF', marketType: 'CN', sinaCode: 'sh515450', marketLabel: 'A股' },
    { symbol: '000001', name: '上证指数', nameEn: 'SSE Composite Index', marketType: 'CN', sinaCode: 'sh000001', marketLabel: 'A股' },
    { symbol: 'XAU', name: '国际金价', nameEn: 'International Gold (CNY/g)', marketType: 'PM', sinaCode: 'hf_XAU', marketLabel: '贵金属' },
    { symbol: 'XAG', name: '国际银价', nameEn: 'International Silver (CNY/g)', marketType: 'PM', sinaCode: 'hf_XAG', marketLabel: '贵金属' },
    { symbol: 'GC', name: '纽约黄金', nameEn: 'NY Gold', marketType: 'PM', sinaCode: 'hf_GC', marketLabel: '贵金属' },
    { symbol: 'SI', name: '纽约白银', nameEn: 'NY Silver', marketType: 'PM', sinaCode: 'hf_SI', marketLabel: '贵金属' },
];
const SINA_SUGGEST_TYPES = '11,22,25,31';
const SINA_SUGGEST_URL = 'http://suggest3.sinajs.cn/suggest';
const SINA_HQ_URL = 'http://hq.sinajs.cn/list=';
/**
 * 股票搜索服务，通过新浪建议接口按名称或代码模糊搜索
 */
class StockSearchService {
    static instance;
    debounceTimer;
    searchGeneration = 0;
    constructor() { }
    static getInstance() {
        if (!StockSearchService.instance) {
            StockSearchService.instance = new StockSearchService();
        }
        return StockSearchService.instance;
    }
    searchLocal(query) {
        if (!query.trim()) {
            return [];
        }
        const normalizedQuery = query.trim().toLowerCase();
        const strippedCode = normalizedQuery.replace(/^(sh|sz|of)/, '');
        return STOCK_DATABASE.filter(stock => {
            return stock.symbol.toLowerCase().includes(normalizedQuery)
                || stock.symbol.toLowerCase().includes(strippedCode)
                || stock.name.includes(query.trim())
                || stock.nameEn.toLowerCase().includes(normalizedQuery)
                || stock.sinaCode.toLowerCase().includes(normalizedQuery)
                || stock.sinaCode.toLowerCase().includes(strippedCode);
        });
    }
    async searchOnline(query) {
        const normalizedQuery = this.normalizeSearchQuery(query);
        if (!normalizedQuery) {
            return [];
        }
        const url = `${SINA_SUGGEST_URL}/type=${SINA_SUGGEST_TYPES}&key=${encodeURIComponent(normalizedQuery)}&name=suggestdata`;
        try {
            const text = await this.httpGet(url);
            return this.parseSinaSuggestResponse(text);
        }
        catch (error) {
            console.error('[Online Search] Error:', error);
            return [];
        }
    }
    /**
     * 通过新浪行情接口直接解析六位代码或带 sh/sz 前缀的代码
     * 用于补充建议接口无法识别交易所前缀 ETF 的情况
     */
    async resolvePmCode(query) {
        const sinaCode = this.toPmSinaCode(query);
        if (!sinaCode) {
            return null;
        }
        const symbol = sinaCode.replace(/^hf_/, '').toUpperCase();
        try {
            const text = await this.httpGet(`${SINA_HQ_URL}${sinaCode}`);
            const match = text.match(/="([^"]+)"/);
            if (!match?.[1]?.trim()) {
                return null;
            }
            const parts = match[1].split(',');
            let name = '';
            for (let i = parts.length - 1; i >= 0; i--) {
                const segment = (parts[i] || '').trim();
                if (!segment || segment === '0' || /^-?\d+(\.\d+)?$/.test(segment)) {
                    continue;
                }
                if (/^\d{4}-\d{2}-\d{2}$/.test(segment) || /^\d{2}:\d{2}:\d{2}$/.test(segment)) {
                    continue;
                }
                name = segment;
                break;
            }
            if (!name) {
                return null;
            }
            const displayName = symbol === 'XAU' ? '国际金价'
                : symbol === 'XAG' ? '国际银价'
                    : symbol === 'GC' ? '纽约金价'
                        : symbol === 'SI' ? '纽约银价'
                            : name;
            return {
                symbol,
                name: displayName,
                nameEn: displayName,
                marketType: 'PM',
                sinaCode,
                marketLabel: '贵金属',
            };
        }
        catch (error) {
            console.error('[PM Code] Error:', error);
            return null;
        }
    }
    async resolveDirectCode(query) {
        const sinaCode = this.toCNSinaCode(query);
        if (!sinaCode) {
            return null;
        }
        const numericCode = sinaCode.replace(/^(sh|sz)/i, '');
        try {
            const text = await this.httpGet(`${SINA_HQ_URL}${sinaCode}`);
            const match = text.match(/="([^"]+)"/);
            if (!match?.[1]?.trim()) {
                return null;
            }
            const name = match[1].split(',')[0]?.trim();
            if (!name) {
                return null;
            }
            return {
                symbol: numericCode,
                name,
                nameEn: name,
                marketType: 'CN',
                sinaCode,
                marketLabel: 'A股',
            };
        }
        catch (error) {
            console.error('[Direct Code] Error:', error);
            return null;
        }
    }
    async searchAll(query) {
        const trimmed = query.trim();
        if (!trimmed) {
            return [];
        }
        const localResults = this.searchLocal(trimmed);
        let onlineResults = [];
        try {
            onlineResults = await this.searchOnline(trimmed);
        }
        catch (error) {
            console.error('[Search] Online search failed, using local only:', error);
        }
        const merged = new Map();
        for (const item of [...localResults, ...onlineResults]) {
            merged.set(`${item.marketType}-${item.sinaCode}`, item);
        }
        // 兜底处理建议接口可能遗漏的 sh512170、512170 等代码
        if (this.toCNSinaCode(trimmed)) {
            const direct = await this.resolveDirectCode(trimmed);
            if (direct) {
                merged.set(`${direct.marketType}-${direct.sinaCode}`, direct);
            }
        }
        // 兜底处理 hf_XAU、黄金、白银等贵金属查询
        if (this.toPmSinaCode(trimmed)) {
            const direct = await this.resolvePmCode(trimmed);
            if (direct) {
                merged.set(`${direct.marketType}-${direct.sinaCode}`, direct);
            }
        }
        return this.sortResults(Array.from(merged.values()), trimmed);
    }
    showSearchBox() {
        const quickPick = vscode.window.createQuickPick();
        quickPick.placeholder = '搜索股票或贵金属，如：兴业、601166、黄金、hf_XAU';
        quickPick.matchOnDescription = false;
        quickPick.matchOnDetail = false;
        return new Promise((resolve) => {
            let settled = false;
            const finish = (result) => {
                if (settled) {
                    return;
                }
                settled = true;
                if (this.debounceTimer) {
                    clearTimeout(this.debounceTimer);
                }
                quickPick.hide();
                quickPick.dispose();
                resolve(result);
            };
            const runSearch = (value) => {
                if (this.debounceTimer) {
                    clearTimeout(this.debounceTimer);
                }
                const trimmed = value.trim();
                if (!trimmed) {
                    quickPick.items = [];
                    quickPick.busy = false;
                    return;
                }
                const generation = ++this.searchGeneration;
                // 立即显示本地匹配结果
                const localResults = this.searchLocal(trimmed);
                if (localResults.length > 0) {
                    quickPick.items = this.toQuickPickItems(localResults, trimmed);
                }
                quickPick.busy = true;
                this.debounceTimer = setTimeout(() => {
                    void (async () => {
                        try {
                            const results = await this.searchAll(trimmed);
                            if (generation !== this.searchGeneration || settled) {
                                return;
                            }
                            if (results.length === 0) {
                                quickPick.items = [{
                                        label: '$(info) 未找到匹配的股票',
                                        alwaysShow: true,
                                    }];
                                return;
                            }
                            quickPick.items = this.toQuickPickItems(results, trimmed);
                        }
                        catch (error) {
                            console.error('[Search UI] Error:', error);
                            if (generation === this.searchGeneration && !settled) {
                                quickPick.items = [{
                                        label: '$(error) 搜索失败，请检查网络后重试',
                                        alwaysShow: true,
                                    }];
                            }
                        }
                        finally {
                            if (generation === this.searchGeneration && !settled) {
                                quickPick.busy = false;
                            }
                        }
                    })();
                }, 150);
            };
            quickPick.onDidChangeValue(runSearch);
            quickPick.onDidAccept(() => {
                const selected = quickPick.selectedItems[0];
                if (!selected?.stock) {
                    return;
                }
                finish(selected.stock);
            });
            quickPick.onDidHide(() => finish(null));
            quickPick.show();
        });
    }
    toQuickPickItems(results, query) {
        return results.map(stock => {
            const labelText = `${stock.sinaCode} | ${stock.name} ${stock.marketLabel}`;
            return {
                label: labelText,
                // 防止 VS Code 内置过滤器隐藏接口匹配结果
                alwaysShow: true,
                filterText: `${stock.sinaCode} ${stock.name} ${stock.symbol} ${stock.marketLabel} ${query}`,
                stock,
            };
        });
    }
    sortResults(results, query) {
        const normalizedQuery = query.trim().toLowerCase();
        return results.sort((a, b) => {
            const score = (item) => {
                const code = item.sinaCode.toLowerCase();
                const symbol = item.symbol.toLowerCase();
                const name = item.name;
                if (code === normalizedQuery || symbol === normalizedQuery) {
                    return 0;
                }
                if (name === query.trim()) {
                    return 1;
                }
                if (code.startsWith(normalizedQuery) || symbol.startsWith(normalizedQuery)) {
                    return 2;
                }
                if (name.startsWith(query.trim())) {
                    return 3;
                }
                if (symbol.includes(normalizedQuery) || code.includes(normalizedQuery)) {
                    return 4;
                }
                if (name.includes(query.trim())) {
                    return 5;
                }
                return 6;
            };
            const diff = score(a) - score(b);
            if (diff !== 0) {
                return diff;
            }
            return a.sinaCode.localeCompare(b.sinaCode);
        });
    }
    parseSinaSuggestResponse(responseText) {
        const results = [];
        const seen = new Set();
        const pattern = /var suggestdata="([^"]*)"/g;
        for (const match of responseText.matchAll(pattern)) {
            const payload = match[1];
            if (!payload) {
                continue;
            }
            for (const entry of payload.split(';')) {
                if (!entry.trim()) {
                    continue;
                }
                const parts = entry.split(',');
                if (parts.length < 4) {
                    continue;
                }
                const name = parts[0].trim();
                const typeCode = parts[1];
                const numericCode = parts[2].trim();
                const rawCode = parts[3].trim().toLowerCase();
                if (!name || !numericCode) {
                    continue;
                }
                let marketType;
                let marketLabel;
                let sinaCode;
                if (typeCode === '31' || rawCode.startsWith('hk')) {
                    marketType = 'HK';
                    marketLabel = '港股';
                    sinaCode = rawCode.startsWith('hk')
                        ? rawCode
                        : `hk${numericCode.padStart(5, '0')}`;
                }
                else if (rawCode.startsWith('gb_') || rawCode.startsWith('us')) {
                    marketType = 'US';
                    marketLabel = '美股';
                    sinaCode = rawCode;
                }
                else {
                    marketType = 'CN';
                    marketLabel = 'A股';
                    // ETF 建议接口返回 of512170，行情接口使用 sh512170 或 sz159545
                    if (rawCode.startsWith('of')) {
                        sinaCode = this.inferCNSinaCode(numericCode);
                    }
                    else if (rawCode.match(/^(sh|sz)/)) {
                        sinaCode = rawCode;
                    }
                    else {
                        sinaCode = this.inferCNSinaCode(numericCode);
                    }
                }
                const dedupeKey = `${marketType}-${sinaCode}`;
                if (seen.has(dedupeKey)) {
                    continue;
                }
                seen.add(dedupeKey);
                results.push({
                    symbol: this.normalizeSymbol(numericCode, marketType),
                    name,
                    nameEn: name,
                    marketType,
                    sinaCode,
                    marketLabel,
                });
            }
        }
        return results;
    }
    normalizeSearchQuery(query) {
        const trimmed = query.trim();
        if (!trimmed) {
            return '';
        }
        // ETF 建议接口要求数字代码，使用 sh512170 会返回空结果
        const prefixed = trimmed.toLowerCase().match(/^(sh|sz)(\d{6})$/);
        if (prefixed) {
            return prefixed[2];
        }
        return trimmed;
    }
    toPmSinaCode(query) {
        return stockDataProvider_1.StockDataProvider.getInstance().toPmSinaCode(query);
    }
    toCNSinaCode(query) {
        const trimmed = query.trim().toLowerCase();
        const prefixed = trimmed.match(/^(sh|sz)(\d{6})$/);
        if (prefixed) {
            return `${prefixed[1]}${prefixed[2]}`;
        }
        if (/^\d{6}$/.test(trimmed)) {
            return this.inferCNSinaCode(trimmed);
        }
        return null;
    }
    inferCNSinaCode(code) {
        // 上海市场：6/688 开头股票、5 开头 ETF、000001 上证指数
        if (code === '000001' || code.startsWith('6') || code.startsWith('5') || code.startsWith('688')) {
            return `sh${code}`;
        }
        // 深圳市场：0/3 开头 A 股、1xxxx ETF（例如 159329）
        return `sz${code}`;
    }
    normalizeSymbol(code, marketType) {
        if (marketType === 'HK') {
            return code.replace(/^0+/, '') || code;
        }
        if (marketType === 'US' || marketType === 'PM') {
            return code.toUpperCase();
        }
        return code;
    }
    httpGet(url) {
        return new Promise((resolve, reject) => {
            const request = http.get(url, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
                    'Referer': 'https://finance.sina.com.cn/',
                    'Accept': '*/*',
                },
                timeout: 5000,
            }, (response) => {
                const chunks = [];
                response.on('data', (chunk) => {
                    chunks.push(buffer_1.Buffer.from(chunk));
                });
                response.on('end', () => {
                    if (response.statusCode !== 200) {
                        reject(new Error(`HTTP ${response.statusCode}`));
                        return;
                    }
                    const buffer = buffer_1.Buffer.concat(chunks);
                    try {
                        resolve(iconv.decode(buffer, 'gbk'));
                    }
                    catch {
                        resolve(buffer.toString('utf8'));
                    }
                });
            });
            request.on('error', reject);
            request.on('timeout', () => {
                request.destroy();
                reject(new Error('Request timeout'));
            });
        });
    }
}
exports.StockSearchService = StockSearchService;
//# sourceMappingURL=stockSearchService.js.map