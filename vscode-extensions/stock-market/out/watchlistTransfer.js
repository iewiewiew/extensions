"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_IMPORT_ITEMS = exports.WATCHLIST_VERSION = exports.WATCHLIST_FORMAT = void 0;
exports.parseWatchlistTransfer = parseWatchlistTransfer;
exports.createWatchlistTransfer = createWatchlistTransfer;
exports.WATCHLIST_FORMAT = 'stock-market-watchlist';
exports.WATCHLIST_VERSION = 1;
exports.MAX_IMPORT_ITEMS = 500;
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function normalizeMarket(value) {
    const market = typeof value === 'string' ? value.trim().toUpperCase() : '';
    return market === 'CN' || market === 'HK' || market === 'US' || market === 'PM'
        ? market
        : undefined;
}
function normalizeCanonicalItem(value) {
    if (!isRecord(value)) {
        return undefined;
    }
    const marketType = normalizeMarket(value.marketType);
    if (!marketType || typeof value.symbol !== 'string') {
        return undefined;
    }
    let symbol = value.symbol.trim().toUpperCase();
    if (marketType === 'CN') {
        symbol = symbol.replace(/^(SH|SZ)/, '');
        if (!/^\d{6}$/.test(symbol)) {
            return undefined;
        }
    }
    else if (marketType === 'HK') {
        symbol = symbol.replace(/^HK/, '');
        if (!/^\d{1,5}$/.test(symbol)) {
            return undefined;
        }
        symbol = symbol.padStart(5, '0');
    }
    else {
        symbol = symbol.replace(marketType === 'US' ? /^GB_/ : /^(HF_|GDS_)/, '');
        if (!/^[A-Z0-9.\-]{1,20}$/.test(symbol)) {
            return undefined;
        }
    }
    const name = typeof value.name === 'string' ? value.name.trim() : '';
    if (!name || name.length > 100) {
        return undefined;
    }
    const item = {
        marketType,
        symbol,
        name,
        showAmplitude: value.showAmplitude === true || value.showTemperature === true,
    };
    if (typeof value.label === 'string' && value.label.trim()) {
        item.label = value.label.trim().slice(0, 32);
    }
    return item;
}
function canonicalFromLegacy(value) {
    if (!isRecord(value) || typeof value.code !== 'string') {
        return undefined;
    }
    const code = value.code.trim().toLowerCase();
    let marketType;
    let symbol;
    if (/^(sh|sz)\d{6}$/.test(code)) {
        marketType = 'CN';
        symbol = code.slice(2);
    }
    else if (/^hk\d{1,5}$/.test(code)) {
        marketType = 'HK';
        symbol = code.slice(2).padStart(5, '0');
    }
    else if (/^gb_[a-z0-9.\-]+$/.test(code)) {
        marketType = 'US';
        symbol = code.slice(3).toUpperCase();
    }
    else if (/^(hf_|gds_)[a-z0-9.\-]+$/.test(code)) {
        marketType = 'PM';
        symbol = code.replace(/^(hf_|gds_)/, '').toUpperCase();
    }
    else {
        return undefined;
    }
    return normalizeCanonicalItem({ ...value, marketType, symbol });
}
function toStoredItem(item) {
    return {
        id: `${item.marketType}-${item.symbol}`,
        symbol: item.symbol,
        name: item.name,
        marketType: item.marketType,
        ...(item.label ? { label: item.label } : {}),
        ...(item.showAmplitude ? { showTemperature: true } : {}),
    };
}
function parseWatchlistTransfer(raw) {
    let values;
    if (Array.isArray(raw)) {
        values = raw;
    }
    else if (isRecord(raw)) {
        if (raw.format !== undefined && raw.format !== exports.WATCHLIST_FORMAT) {
            throw new Error('不是受支持的自选股文件');
        }
        if (raw.format === exports.WATCHLIST_FORMAT && raw.version !== exports.WATCHLIST_VERSION) {
            throw new Error(`暂不支持该文件版本：${String(raw.version)}`);
        }
        values = raw.watchlist;
    }
    if (!Array.isArray(values)) {
        throw new Error('JSON 格式无效，需包含 watchlist 数组');
    }
    const watchlist = [];
    const seen = new Set();
    let invalidCount = 0;
    let duplicateCount = 0;
    let truncatedCount = 0;
    for (const value of values) {
        const canonical = normalizeCanonicalItem(value) ?? canonicalFromLegacy(value);
        if (!canonical) {
            invalidCount += 1;
            continue;
        }
        const key = `${canonical.marketType}-${canonical.symbol}`;
        if (seen.has(key)) {
            duplicateCount += 1;
            continue;
        }
        seen.add(key);
        if (watchlist.length >= exports.MAX_IMPORT_ITEMS) {
            truncatedCount += 1;
            continue;
        }
        watchlist.push(toStoredItem(canonical));
    }
    if (watchlist.length === 0) {
        throw new Error('未找到有效的自选股数据');
    }
    return { watchlist, invalidCount, duplicateCount, truncatedCount };
}
function createWatchlistTransfer(watchlist, exportedAt = new Date().toISOString()) {
    const seen = new Set();
    const items = [];
    for (const value of watchlist) {
        const item = normalizeCanonicalItem(value);
        if (!item) {
            continue;
        }
        const key = `${item.marketType}-${item.symbol}`;
        if (!seen.has(key)) {
            seen.add(key);
            items.push(item);
        }
    }
    return {
        format: exports.WATCHLIST_FORMAT,
        version: exports.WATCHLIST_VERSION,
        exportedAt,
        watchlist: items,
    };
}
//# sourceMappingURL=watchlistTransfer.js.map