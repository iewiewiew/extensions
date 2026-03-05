export const WATCHLIST_FORMAT = 'stock-market-watchlist';
export const WATCHLIST_VERSION = 1;
export const MAX_IMPORT_ITEMS = 500;

export type TransferMarketType = 'CN' | 'HK' | 'US' | 'PM';

export interface TransferWatchlistItem {
    marketType: TransferMarketType;
    symbol: string;
    name: string;
    label?: string;
    showAmplitude?: boolean;
}

export interface StoredWatchlistItem {
    id: string;
    symbol: string;
    name: string;
    marketType: TransferMarketType;
    label?: string;
    showTemperature?: boolean;
}

export interface WatchlistTransferFile {
    format: typeof WATCHLIST_FORMAT;
    version: typeof WATCHLIST_VERSION;
    exportedAt: string;
    watchlist: TransferWatchlistItem[];
}

export interface ParsedWatchlist {
    watchlist: StoredWatchlistItem[];
    invalidCount: number;
    duplicateCount: number;
    truncatedCount: number;
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeMarket(value: unknown): TransferMarketType | undefined {
    const market = typeof value === 'string' ? value.trim().toUpperCase() : '';
    return market === 'CN' || market === 'HK' || market === 'US' || market === 'PM'
        ? market
        : undefined;
}

function normalizeCanonicalItem(value: unknown): TransferWatchlistItem | undefined {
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
    } else if (marketType === 'HK') {
        symbol = symbol.replace(/^HK/, '');
        if (!/^\d{1,5}$/.test(symbol)) {
            return undefined;
        }
        symbol = symbol.padStart(5, '0');
    } else {
        symbol = symbol.replace(marketType === 'US' ? /^GB_/ : /^(HF_|GDS_)/, '');
        if (!/^[A-Z0-9.\-]{1,20}$/.test(symbol)) {
            return undefined;
        }
    }

    const name = typeof value.name === 'string' ? value.name.trim() : '';
    if (!name || name.length > 100) {
        return undefined;
    }

    const item: TransferWatchlistItem = {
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

function canonicalFromLegacy(value: unknown): TransferWatchlistItem | undefined {
    if (!isRecord(value) || typeof value.code !== 'string') {
        return undefined;
    }
    const code = value.code.trim().toLowerCase();
    let marketType: TransferMarketType;
    let symbol: string;
    if (/^(sh|sz)\d{6}$/.test(code)) {
        marketType = 'CN';
        symbol = code.slice(2);
    } else if (/^hk\d{1,5}$/.test(code)) {
        marketType = 'HK';
        symbol = code.slice(2).padStart(5, '0');
    } else if (/^gb_[a-z0-9.\-]+$/.test(code)) {
        marketType = 'US';
        symbol = code.slice(3).toUpperCase();
    } else if (/^(hf_|gds_)[a-z0-9.\-]+$/.test(code)) {
        marketType = 'PM';
        symbol = code.replace(/^(hf_|gds_)/, '').toUpperCase();
    } else {
        return undefined;
    }
    return normalizeCanonicalItem({ ...value, marketType, symbol });
}

function toStoredItem(item: TransferWatchlistItem): StoredWatchlistItem {
    return {
        id: `${item.marketType}-${item.symbol}`,
        symbol: item.symbol,
        name: item.name,
        marketType: item.marketType,
        ...(item.label ? { label: item.label } : {}),
        ...(item.showAmplitude ? { showTemperature: true } : {}),
    };
}

export function parseWatchlistTransfer(raw: unknown): ParsedWatchlist {
    let values: unknown;
    if (Array.isArray(raw)) {
        values = raw;
    } else if (isRecord(raw)) {
        if (raw.format !== undefined && raw.format !== WATCHLIST_FORMAT) {
            throw new Error('不是受支持的自选股文件');
        }
        if (raw.format === WATCHLIST_FORMAT && raw.version !== WATCHLIST_VERSION) {
            throw new Error(`暂不支持该文件版本：${String(raw.version)}`);
        }
        values = raw.watchlist;
    }
    if (!Array.isArray(values)) {
        throw new Error('JSON 格式无效，需包含 watchlist 数组');
    }

    const watchlist: StoredWatchlistItem[] = [];
    const seen = new Set<string>();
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
        if (watchlist.length >= MAX_IMPORT_ITEMS) {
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

export function createWatchlistTransfer(
    watchlist: StoredWatchlistItem[],
    exportedAt = new Date().toISOString(),
): WatchlistTransferFile {
    const seen = new Set<string>();
    const items: TransferWatchlistItem[] = [];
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
        format: WATCHLIST_FORMAT,
        version: WATCHLIST_VERSION,
        exportedAt,
        watchlist: items,
    };
}
