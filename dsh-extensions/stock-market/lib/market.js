/**
 * 市场与代码归一（纯函数，无 IO）。
 *
 * 四端共用 `stock-market-watchlist` v1 的 canonical 形态：`marketType`（CN/HK/US/PM）+ `symbol`。
 * DSH 端在此之上多存一个 `quoteId`（东财 `市场号.代码`），由 suggest 接口回填，用于报价时免解析。
 * @module dsh-stock-market/market
 */

/** 四类市场。 */
export const MARKET_TYPES = ['CN', 'HK', 'US', 'PM'];

/** 报价与搜索用的东财市场号（suggest 的 `QuoteID` 前缀）。 */
export const MARKET_NUMBERS = Object.freeze({ CN: '1|0', HK: '116', US: '105|106|107', PM: '122' });

/**
 * 从用户输入里猜市场与代码。
 *
 * 支持 `600519`、`sh600519`、`hk00700`、`gb_aapl`、`hf_xau`，以及纯字母代码（按美股/贵金属猜）。
 * 名称、拼音走 suggest，不在此处猜测。
 * @param {string} input 原始输入。
 * @returns {{ marketType: string, symbol: string } | null} 猜测结果，无法判断时为 null。
 */
export function guessSymbol(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (/^(?:(?:118\.|gds_))?au9999$/i.test(raw) || /^(黄金\s*9999|沪金99|国内金价)$/.test(raw)) {
    return { marketType: 'PM', symbol: 'AU9999' };
  }

  const prefixed = lower.match(/^(sh|sz)(\d{6})$/);
  if (prefixed) return { marketType: 'CN', symbol: prefixed[2] };

  const hk = lower.match(/^hk(\d{1,5})$/);
  if (hk) return { marketType: 'HK', symbol: hk[1].padStart(5, '0') };

  const us = lower.match(/^gb_([a-z][a-z0-9.\-]{0,19})$/);
  if (us) return { marketType: 'US', symbol: us[1].toUpperCase() };

  const pm = lower.match(/^(hf_|gds_)([a-z0-9]{1,20})$/);
  if (pm) return { marketType: 'PM', symbol: pm[2].toUpperCase() };

  if (/^\d{6}$/.test(raw)) return { marketType: 'CN', symbol: raw };
  if (/^\d{1,5}$/.test(raw)) return { marketType: 'HK', symbol: raw.padStart(5, '0') };
  if (/^[A-Za-z][A-Za-z0-9.\-]{0,19}$/.test(raw)) {
    const symbol = raw.toUpperCase();
    return { marketType: KNOWN_PRECIOUS.has(symbol) ? 'PM' : 'US', symbol };
  }
  return null;
}

/** 常见贵金属代码；无 suggest 时用于区分 PM 与美股。 */
const KNOWN_PRECIOUS = new Set(['XAU', 'XAG', 'XPT', 'XPD', 'GC', 'SI']);

/**
 * 无 suggest 时的确定性 secid 兜底。
 * @param {string} marketType 市场类型。
 * @param {string} symbol 归一后的代码。
 * @returns {string | null} 东财 secid。
 */
export function fallbackQuoteId(marketType, symbol) {
  switch (marketType) {
    case 'CN':
      if (!/^\d{6}$/.test(symbol)) return null;
      // 沪市 6/9/5 开头，其余按深市；北交所（4/8 开头）在东财按 0 市场登记。
      return `${/^[695]/.test(symbol) ? '1' : '0'}.${symbol}`;
    case 'HK':
      return `116.${symbol.padStart(5, '0')}`;
    case 'US':
      // 交易所号（105/106/107）只有 suggest 能确定，兜底按纳斯达克。
      return `105.${symbol.toUpperCase()}`;
    case 'PM':
      return symbol.toUpperCase() === 'AU9999' ? '118.AU9999' : `122.${symbol.toUpperCase()}`;
    default:
      return null;
  }
}

/**
 * 归一一条 canonical 自选项，兼容 Chrome 旧版 `code` 字段。
 * @param {unknown} item 原始条目。
 * @returns {{ marketType: string, symbol: string, name: string, quoteId?: string, showAmplitude: boolean } | null} 归一结果。
 */
export function normalizeItem(item) {
  if (!item || typeof item !== 'object') return null;
  const source = /** @type {Record<string, unknown>} */ (item);

  if (typeof source.marketType === 'string' && typeof source.symbol === 'string') {
    const marketType = source.marketType.trim().toUpperCase();
    if (!MARKET_TYPES.includes(marketType)) return null;
    const symbol = normalizeSymbol(marketType, source.symbol);
    if (symbol === null) return null;
    return shape(marketType, symbol, source);
  }

  if (typeof source.code === 'string') {
    const guessed = guessSymbol(source.code);
    if (guessed === null) return null;
    return shape(guessed.marketType, guessed.symbol, source);
  }

  return null;
}

/**
 * 按市场归一代码。
 * @param {string} marketType 市场类型。
 * @param {string} raw 原始代码。
 * @returns {string | null} 归一代码。
 */
export function normalizeSymbol(marketType, raw) {
  const value = String(raw ?? '').trim();
  switch (marketType) {
    case 'CN': {
      const symbol = value.replace(/^(SH|SZ)/i, '');
      return /^\d{6}$/.test(symbol) ? symbol : null;
    }
    case 'HK': {
      const symbol = value.replace(/^HK/i, '');
      return /^\d{1,5}$/.test(symbol) ? symbol.padStart(5, '0') : null;
    }
    case 'US': {
      const symbol = value.replace(/^GB_/i, '').toUpperCase();
      return /^[A-Z0-9.\-]{1,20}$/.test(symbol) ? symbol : null;
    }
    case 'PM': {
      const symbol = value.replace(/^(HF_|GDS_)/i, '').toUpperCase();
      return /^[A-Z0-9.\-]{1,20}$/.test(symbol) ? symbol : null;
    }
    default:
      return null;
  }
}

/**
 * 由 suggest 返回行构造 canonical 条目；`QuoteID` 即 secid。
 * @param {Record<string, unknown>} row suggest 的一行。
 * @param {string} [fallbackMarket] 调用方指定的市场。
 * @returns {{ marketType: string, symbol: string, name: string, quoteId: string, showAmplitude: boolean } | null} 条目。
 */
export function itemFromSuggest(row, fallbackMarket) {
  if (!row || typeof row !== 'object') return null;
  const quoteId = typeof row.QuoteID === 'string' ? row.QuoteID : '';
  const marketType = marketFromQuoteId(quoteId) ?? marketFromClassify(row.Classify) ?? fallbackMarket ?? null;
  const symbol = typeof row.Code === 'string' ? row.Code : '';
  if (!marketType || !symbol) return null;
  const normalized = normalizeSymbol(marketType, symbol);
  if (normalized === null) return null;
  return {
    marketType,
    symbol: normalized,
    name: typeof row.Name === 'string' && row.Name.trim() ? row.Name.trim() : normalized,
    quoteId,
    showAmplitude: false,
  };
}

/**
 * secid 的市场号 → 市场类型。
 * @param {string} quoteId `市场号.代码`。
 * @returns {string | null} 市场类型。
 */
export function marketFromQuoteId(quoteId) {
  const prefix = String(quoteId ?? '').split('.')[0];
  if (prefix === '1' || prefix === '0') return 'CN';
  if (prefix === '116') return 'HK';
  if (prefix === '105' || prefix === '106' || prefix === '107') return 'US';
  if (prefix === '122' || prefix === '118') return 'PM';
  return null;
}

/**
 * suggest 的 `Classify` → 市场类型；板块/指数不映射（由调用方过滤）。
 * @param {unknown} classify suggest 的分类字段。
 * @returns {string | null} 市场类型。
 */
export function marketFromClassify(classify) {
  switch (classify) {
    case 'AStock': return 'CN';
    case 'HK': return 'HK';
    case 'UsStock': return 'US';
    case 'FORPM': return 'PM';
    default: return null;
  }
}

/**
 * suggest 里不可作为股票报价的分类。
 *
 * 只排除板块/概念（`BK`）：指数（`Index`，如上证指数）与 ETF（`Fund`）都是用户真的会看的自选项。
 */
export const NON_SECURITY_CLASSIFY = new Set(['BK']);

/** 内部：拼一条 canonical 条目。 */
function shape(marketType, symbol, source) {
  const entry = {
    marketType,
    symbol,
    name: typeof source.name === 'string' && source.name.trim() ? source.name.trim().slice(0, 40) : symbol,
    showAmplitude: source.showAmplitude === true || source.showTemperature === true,
  };
  if (marketType === 'PM' && symbol === 'AU9999') entry.quoteId = '118.AU9999';
  else if (typeof source.quoteId === 'string' && source.quoteId.includes('.')) entry.quoteId = source.quoteId;
  else {
    const fallback = fallbackQuoteId(marketType, symbol);
    if (fallback !== null) entry.quoteId = fallback;
  }
  if (typeof source.label === 'string' && source.label.trim()) entry.label = source.label.trim().slice(0, 20);
  return entry;
}
