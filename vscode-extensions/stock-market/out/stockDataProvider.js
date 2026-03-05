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
exports.StockDataProvider = void 0;
const http = __importStar(require("http"));
const https = __importStar(require("https"));
const buffer_1 = require("buffer");
const iconv = __importStar(require("iconv-lite"));
const PM_SINA_CODES = {
    xau: 'hf_XAU',
    xag: 'hf_XAG',
    gc: 'hf_GC',
    si: 'hf_SI',
};
const PM_ALIASES = {
    黄金: 'hf_XAU',
    白银: 'hf_XAG',
    国际金价: 'hf_XAU',
    国际银价: 'hf_XAG',
    伦敦金: 'hf_XAU',
    伦敦银: 'hf_XAG',
    现货黄金: 'hf_XAU',
    现货白银: 'hf_XAG',
    纽约黄金: 'hf_GC',
    纽约白银: 'hf_SI',
    gold: 'hf_XAU',
    silver: 'hf_XAG',
};
const TROY_OZ_TO_GRAM = 31.1034768;
const PM_CNY_NAMES = {
    XAU: '国际金价',
    XAG: '国际银价',
    GC: '纽约金价',
    SI: '纽约银价',
};
/**
 * 股票行情数据提供器，负责从接口获取行情数据
 */
class StockDataProvider {
    static instance;
    constructor() { }
    static getInstance() {
        if (!StockDataProvider.instance) {
            StockDataProvider.instance = new StockDataProvider();
        }
        return StockDataProvider.instance;
    }
    /**
     * 从新浪财经接口获取股票行情
     * 接口：http://hq.sinajs.cn/list=${code}
     */
    async fetchStockData(symbol, marketType) {
        try {
            // 校验输入参数
            if (!symbol || symbol.trim() === '') {
                console.error('[Fetch] Invalid symbol provided');
                return null;
            }
            const upperSymbol = symbol.trim().toUpperCase();
            console.log(`\n[Fetch] ========== Fetching ${upperSymbol} (${marketType}) ==========`);
            const stockCode = this.formatSinaCode(upperSymbol, marketType);
            const url = marketType === 'PM'
                ? `http://hq.sinajs.cn/list=${stockCode},USDCNY`
                : `http://hq.sinajs.cn/list=${stockCode}`;
            console.log(`[Fetch] Formatted code: ${stockCode}`);
            console.log(`[Fetch] Request URL: ${url}`);
            // 使用 Node.js HTTP 模块请求数据，避免跨域限制
            const text = await this.httpGet(url);
            console.log(`[Fetch] Received response, length: ${text.length}`);
            let stockData = this.parseSinaResponse(text, upperSymbol, marketType);
            if (marketType === 'PM' && stockData) {
                const usdCnyRate = this.extractUsdcnyRate(text);
                stockData = this.convertPmToCny(stockData, upperSymbol, usdCnyRate);
            }
            if (!stockData) {
                console.error(`[Fetch] Failed to parse data for ${upperSymbol}`);
                throw new Error('Failed to parse Sina API response');
            }
            console.log(`[Fetch] Successfully fetched ${upperSymbol}: $${stockData.price}`);
            console.log(`[Fetch] ========== End fetching ${upperSymbol} ==========\n`);
            return stockData;
        }
        catch (error) {
            console.error(`[Fetch] Error for ${symbol}:`, error);
            return null;
        }
    }
    /**
     * 使用 Node.js 原生模块发送 HTTP GET 请求
     */
    httpGet(url) {
        return new Promise((resolve, reject) => {
            const lib = url.startsWith('https') ? https : http;
            console.log(`[Sina API] Requesting: ${url}`);
            const request = lib.get(url, {
                headers: {
                    'Accept': '*/*',
                    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
                    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Referer': 'https://finance.sina.com.cn/',
                    'Cache-Control': 'no-cache',
                    'Pragma': 'no-cache'
                },
                timeout: 10000
            }, (response) => {
                console.log(`[Sina API] Response status: ${response.statusCode}`);
                const chunks = [];
                response.on('data', (chunk) => {
                    chunks.push(buffer_1.Buffer.from(chunk));
                });
                response.on('end', () => {
                    const buffer = buffer_1.Buffer.concat(chunks);
                    console.log(`[Sina API] Received ${buffer.length} bytes`);
                    // 检查禁止访问或其他错误响应
                    if (response.statusCode !== 200) {
                        console.error(`[Sina API] HTTP Error: ${response.statusCode}`);
                        console.error(`[Sina API] Response:`, buffer.toString('utf8').substring(0, 200));
                        reject(new Error(`HTTP ${response.statusCode}: ${buffer.toString('utf8').substring(0, 100)}`));
                        return;
                    }
                    // 新浪接口的 A 股响应使用 GBK 编码
                    // 使用 iconv-lite 正确解码
                    let data;
                    try {
                        // 将 GBK 响应解码为 UTF-8
                        data = iconv.decode(buffer, 'gbk');
                        console.log(`[Sina API] Decoded from GBK, length: ${data.length}`);
                        console.log(`[Sina API] First 100 chars:`, data.substring(0, 100));
                    }
                    catch (decodeError) {
                        console.warn('[Sina API] GBK decode failed, trying UTF-8:', decodeError);
                        data = buffer.toString('utf8');
                    }
                    // 检查响应内容是否包含禁止访问提示
                    if (data.toLowerCase().includes('forbidden') || data.toLowerCase().includes('access denied')) {
                        console.error('[Sina API] Access forbidden - check headers');
                        reject(new Error('Access forbidden by Sina API'));
                        return;
                    }
                    resolve(data);
                });
            });
            request.on('error', (error) => {
                console.error(`[Sina API] Request error:`, error.message);
                reject(error);
            });
            request.on('timeout', () => {
                request.destroy();
                console.error(`[Sina API] Request timeout`);
                reject(new Error('Request timeout after 10 seconds'));
            });
        });
    }
    /**
     * 通过一次新浪接口请求批量获取行情
     */
    async fetchMultipleStocks(stocks) {
        if (stocks.length === 0) {
            return new Map();
        }
        if (stocks.length === 1) {
            const stock = stocks[0];
            const data = await this.fetchStockData(stock.symbol, stock.marketType);
            const dataMap = new Map();
            if (data) {
                dataMap.set(stock.symbol, data);
            }
            return dataMap;
        }
        try {
            const codeEntries = stocks.map(stock => ({
                stock,
                sinaCode: this.formatSinaCode(stock.symbol, stock.marketType)
            }));
            const hasPm = stocks.some(stock => stock.marketType === 'PM');
            const listCodes = codeEntries.map(e => e.sinaCode).join(',');
            const url = `http://hq.sinajs.cn/list=${listCodes}${hasPm ? ',USDCNY' : ''}`;
            const text = await this.httpGet(url);
            const usdCnyRate = hasPm ? this.extractUsdcnyRate(text) : NaN;
            const dataMap = new Map();
            for (const entry of codeEntries) {
                const pattern = new RegExp(`var hq_str_${entry.sinaCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}="([^"]*)"`);
                const match = text.match(pattern);
                if (match) {
                    const syntheticResponse = `var hq_str_${entry.sinaCode}="${match[1]}";`;
                    let data = this.parseSinaResponse(syntheticResponse, entry.stock.symbol, entry.stock.marketType);
                    if (data && entry.stock.marketType === 'PM') {
                        data = this.convertPmToCny(data, entry.stock.symbol, usdCnyRate);
                    }
                    if (data) {
                        dataMap.set(entry.stock.symbol, data);
                    }
                }
            }
            return dataMap;
        }
        catch (error) {
            console.error('[Fetch] Batch fetch failed, falling back to parallel:', error);
            const promises = stocks.map(async (stock) => {
                const data = await this.fetchStockData(stock.symbol, stock.marketType);
                return { symbol: stock.symbol, data };
            });
            const results = await Promise.all(promises);
            const dataMap = new Map();
            results.forEach(result => {
                if (result.data) {
                    dataMap.set(result.symbol, result.data);
                }
            });
            return dataMap;
        }
    }
    /**
     * 将股票代码转换为新浪财经接口格式
     * 不同市场使用不同前缀，且前缀必须小写（sh_、sz_、hk_、gb_）
     */
    formatSinaCode(symbol, marketType) {
        const trimmed = symbol.trim();
        if (marketType === 'PM') {
            const pmCode = this.toPmSinaCode(trimmed);
            if (pmCode) {
                return pmCode;
            }
        }
        // 用户保存完整新浪代码时保留 sh/sz 前缀，例如 sz159545
        if (marketType === 'CN') {
            const prefixed = trimmed.match(/^(sh|sz)(\d{6})$/i);
            if (prefixed) {
                return `${prefixed[1].toLowerCase()}${prefixed[2]}`;
            }
        }
        // 移除已有前缀，避免重复添加
        const cleanSymbol = trimmed.replace(/^(sh|sz|hk|gb_|ss|hf_)/i, '');
        const upperSymbol = cleanSymbol.toUpperCase();
        console.log(`[Format] Input: "${symbol}" (${marketType})`);
        console.log(`[Format] Cleaned: "${cleanSymbol}" -> Uppercase: "${upperSymbol}"`);
        let result;
        switch (marketType) {
            case 'PM':
                result = PM_SINA_CODES[cleanSymbol.toLowerCase()] || `hf_${cleanSymbol.toUpperCase()}`;
                break;
            case 'US':
                // 美股使用小写 gb_ 前缀
                result = `gb_${upperSymbol}`;
                break;
            case 'HK':
                // 港股代码需补齐为五位，例如 0941 转为 hk00941
                result = `hk${cleanSymbol.replace(/\D/g, '').padStart(5, '0')}`;
                break;
            case 'CN':
                // 上海市场：6xxxxx、5xxxxx（ETF）、688xxx，以及 sh000001 指数
                // 深圳市场：0/3xxxxx（A 股/创业板）、1xxxxx（ETF，例如 159329）
                if (cleanSymbol === '000001' ||
                    cleanSymbol.startsWith('6') ||
                    cleanSymbol.startsWith('5') ||
                    cleanSymbol.startsWith('688')) {
                    result = `sh${upperSymbol}`;
                }
                else if (cleanSymbol.startsWith('0') ||
                    cleanSymbol.startsWith('3') ||
                    cleanSymbol.startsWith('1')) {
                    result = `sz${upperSymbol}`;
                }
                else {
                    result = `sh${upperSymbol}`;
                }
                break;
            default:
                result = upperSymbol;
        }
        console.log(`[Format] Result: "${result}"`);
        return result;
    }
    /**
     * 解析新浪财经接口响应
     * A 股格式：var hq_str_<code>="name,todayOpen,yesterdayClose,currentPrice,highest,lowest,...";
     */
    parseSinaResponse(responseText, symbol, marketType) {
        try {
            console.log(`\n[Parse] ========== Parsing ${symbol} (${marketType}) ==========`);
            console.log(`[Parse] Raw response length: ${responseText.length}`);
            console.log(`[Parse] Raw response:`, responseText);
            // 检查空响应或无效响应
            if (!responseText || responseText.trim() === '') {
                console.warn('[Parse] Empty response received');
                return null;
            }
            // 提取响应中的数据部分
            // 示例：var hq_str_gb_aapl="Apple Inc.,150.25,149.50,150.00,151.00,149.00,..."
            const match = responseText.match(/="([^"]+)"/);
            if (!match || match[1] === undefined || match[1].trim() === '') {
                console.warn(`[Parse] Empty data for ${symbol} (${marketType}), check symbol/code format`);
                return null;
            }
            const dataString = match[1];
            const dataParts = dataString.split(',');
            console.log(`[Parse] Data parts count: ${dataParts.length}`);
            if (dataParts.length < 6) {
                console.warn(`[Parse] Incomplete data for ${symbol}:`, dataParts);
                return null;
            }
            if (marketType === 'HK') {
                return this.parseHKStock(dataParts, symbol);
            }
            if (marketType === 'US') {
                return this.parseUSStock(dataParts, symbol);
            }
            if (marketType === 'PM') {
                return this.parsePmQuote(dataParts, symbol);
            }
            return this.parseCNStock(dataParts, symbol);
        }
        catch (error) {
            console.error('[Parse] Exception while parsing:', error);
            console.error('[Parse] Response text:', responseText);
            return null;
        }
    }
    /**
     * 解析港股响应
     * 格式：enName,cnName,open,prevClose,high,low,current,change,changePercent,...
     */
    parseHKStock(dataParts, symbol) {
        const name = (dataParts[1] || dataParts[0] || symbol).trim();
        const todayOpen = parseFloat(dataParts[2]);
        const yesterdayClose = parseFloat(dataParts[3]);
        const highest = parseFloat(dataParts[4]);
        const lowest = parseFloat(dataParts[5]);
        const currentPrice = parseFloat(dataParts[6]);
        if (!currentPrice || isNaN(currentPrice)) {
            console.warn(`[Parse] Invalid HK price for ${symbol}: ${dataParts[6]}`);
            return null;
        }
        const change = dataParts[7] ? parseFloat(dataParts[7]) : currentPrice - yesterdayClose;
        const changePercent = dataParts[8]
            ? parseFloat(dataParts[8])
            : (yesterdayClose > 0 ? (change / yesterdayClose) * 100 : 0);
        const volume = parseFloat(dataParts[12]) || parseFloat(dataParts[11]) || 0;
        const amplitude = yesterdayClose > 0
            ? ((highest - lowest) / yesterdayClose) * 100
            : undefined;
        return {
            symbol: symbol.toUpperCase(),
            name,
            price: currentPrice,
            change: parseFloat(change.toFixed(2)),
            changePercent: parseFloat(changePercent.toFixed(2)),
            volume: Math.floor(volume),
            open: todayOpen || currentPrice,
            high: highest || currentPrice,
            low: lowest || currentPrice,
            previousClose: yesterdayClose || currentPrice,
            amplitude: amplitude !== undefined ? parseFloat(amplitude.toFixed(2)) : undefined,
            timestamp: new Date()
        };
    }
    /**
     * 解析美股响应（gb_ 前缀）
     */
    parseUSStock(dataParts, symbol) {
        const name = (dataParts[0] || symbol).trim();
        const currentPrice = parseFloat(dataParts[1]);
        const changePercent = parseFloat(dataParts[2]);
        const highest = parseFloat(dataParts[5]) || currentPrice;
        const lowest = parseFloat(dataParts[6]) || currentPrice;
        const yesterdayClose = parseFloat(dataParts[8]) || currentPrice;
        const todayOpen = parseFloat(dataParts[26]) || currentPrice;
        if (!currentPrice || isNaN(currentPrice)) {
            console.warn(`[Parse] Invalid US price for ${symbol}: ${dataParts[1]}`);
            return null;
        }
        const change = yesterdayClose > 0 ? currentPrice - yesterdayClose : (changePercent / 100) * currentPrice;
        const volume = parseFloat(dataParts[10]) || 0;
        return {
            symbol: symbol.toUpperCase(),
            name,
            price: currentPrice,
            change: parseFloat(change.toFixed(2)),
            changePercent: parseFloat((changePercent || 0).toFixed(2)),
            volume: Math.floor(volume),
            open: todayOpen || currentPrice,
            high: highest,
            low: lowest,
            previousClose: yesterdayClose || currentPrice,
            timestamp: new Date()
        };
    }
    /**
     * 解析国际贵金属响应（hf_ 前缀）
     * 格式：price,prevClose,open,...,high,low,time,...,date,name
     */
    parsePmQuote(dataParts, symbol) {
        if (dataParts.length < 6) {
            return null;
        }
        const price = parseFloat(dataParts[0]);
        const previousClose = parseFloat(dataParts[1]);
        const open = parseFloat(dataParts[2]);
        const high = parseFloat(dataParts[4]);
        const low = parseFloat(dataParts[5]);
        let name = '';
        for (let i = dataParts.length - 1; i >= 0; i--) {
            const segment = (dataParts[i] || '').trim();
            if (!segment || segment === '0' || /^-?\d+(\.\d+)?$/.test(segment)) {
                continue;
            }
            if (/^\d{4}-\d{2}-\d{2}$/.test(segment) || /^\d{2}:\d{2}:\d{2}$/.test(segment)) {
                continue;
            }
            name = segment;
            break;
        }
        if (!price || isNaN(price)) {
            console.warn(`[Parse] Invalid PM price for ${symbol}: ${dataParts[0]}`);
            return null;
        }
        const prev = !isNaN(previousClose) && previousClose > 0 ? previousClose : price;
        const change = price - prev;
        const changePercent = prev > 0 ? (change / prev) * 100 : 0;
        return {
            symbol: symbol.toUpperCase(),
            name: name || symbol.toUpperCase(),
            price,
            change: parseFloat(change.toFixed(2)),
            changePercent: parseFloat(changePercent.toFixed(2)),
            volume: 0,
            open: !isNaN(open) && open > 0 ? open : price,
            high: !isNaN(high) && high > 0 ? high : price,
            low: !isNaN(low) && low > 0 ? low : price,
            previousClose: prev,
            unit: 'USD/oz',
            timestamp: new Date()
        };
    }
    parseUsdcnyParts(parts) {
        if (parts.length < 4) {
            return NaN;
        }
        const current = parseFloat(parts[3]);
        if (!isNaN(current) && current > 0) {
            return current;
        }
        const bid = parseFloat(parts[1]);
        const ask = parseFloat(parts[2]);
        if (!isNaN(bid) && !isNaN(ask) && bid > 0 && ask > 0) {
            return (bid + ask) / 2;
        }
        return NaN;
    }
    extractUsdcnyRate(text) {
        for (const code of ['USDCNY', 'fx_susdcny']) {
            const match = text.match(new RegExp(`var\\s+hq_str_${code}="([^"]*)"`, 'i'));
            if (!match?.[1]) {
                continue;
            }
            const rate = this.parseUsdcnyParts(match[1].split(','));
            if (!isNaN(rate) && rate > 0) {
                return rate;
            }
        }
        return NaN;
    }
    getPmPriceDigits(symbol) {
        const upper = symbol.toUpperCase();
        return upper === 'XAG' || upper === 'SI' ? 2 : 3;
    }
    convertPmToCny(data, symbol, usdCnyRate) {
        if (!data || isNaN(usdCnyRate) || usdCnyRate <= 0) {
            return data;
        }
        const digits = this.getPmPriceDigits(symbol);
        const factor = usdCnyRate / TROY_OZ_TO_GRAM;
        const convert = (value) => parseFloat((value * factor).toFixed(digits));
        const price = convert(data.price);
        const previousClose = convert(data.previousClose);
        const change = parseFloat((price - previousClose).toFixed(digits));
        const changePercent = previousClose > 0
            ? parseFloat(((change / previousClose) * 100).toFixed(2))
            : 0;
        return {
            ...data,
            name: PM_CNY_NAMES[symbol.toUpperCase()] || data.name,
            price,
            open: convert(data.open),
            high: convert(data.high),
            low: convert(data.low),
            previousClose,
            change,
            changePercent,
            unit: '元/克',
        };
    }
    toPmSinaCode(query) {
        const trimmed = query.trim().toLowerCase().replace(/\s/g, '');
        if (!trimmed) {
            return null;
        }
        if (PM_ALIASES[trimmed]) {
            return PM_ALIASES[trimmed];
        }
        if (/^hf_[a-z0-9]+$/i.test(trimmed)) {
            return `hf_${trimmed.slice(3).toUpperCase()}`;
        }
        if (PM_SINA_CODES[trimmed]) {
            return PM_SINA_CODES[trimmed];
        }
        return null;
    }
    /**
     * 解析 A 股、ETF 和指数响应
     * 格式：name,open,prevClose,current,high,low,bid,ask,...
     */
    parseCNStock(dataParts, symbol) {
        const name = (dataParts[0] || `${symbol} Stock`).trim();
        const todayOpen = parseFloat(dataParts[1]);
        const yesterdayClose = parseFloat(dataParts[2]);
        const currentPrice = parseFloat(dataParts[3]);
        const highest = parseFloat(dataParts[4]);
        const lowest = parseFloat(dataParts[5]);
        if (!currentPrice || currentPrice === 0 || isNaN(currentPrice)) {
            console.warn(`[Parse] Invalid CN price for ${symbol}: ${dataParts[3]}`);
            return null;
        }
        const change = currentPrice - yesterdayClose;
        const changePercent = yesterdayClose > 0 ? (change / yesterdayClose) * 100 : 0;
        const volume = parseFloat(dataParts[8]) || 0;
        let amplitude;
        if (dataParts.length > 43 && dataParts[43]) {
            const parsed = parseFloat(dataParts[43]);
            if (!isNaN(parsed) && parsed > 0) {
                amplitude = parsed;
            }
        }
        if (amplitude === undefined && yesterdayClose > 0) {
            amplitude = ((highest - lowest) / yesterdayClose) * 100;
        }
        return {
            symbol: symbol.toUpperCase(),
            name,
            price: currentPrice,
            change: parseFloat(change.toFixed(2)),
            changePercent: parseFloat(changePercent.toFixed(2)),
            volume: Math.floor(volume),
            open: todayOpen || currentPrice,
            high: highest || currentPrice,
            low: lowest || currentPrice,
            previousClose: yesterdayClose || currentPrice,
            amplitude: amplitude !== undefined ? parseFloat(amplitude.toFixed(2)) : undefined,
            timestamp: new Date()
        };
    }
}
exports.StockDataProvider = StockDataProvider;
//# sourceMappingURL=stockDataProvider.js.map