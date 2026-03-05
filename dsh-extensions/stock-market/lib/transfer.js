/**
 * 自选股交换格式 v1（与 Chrome / VSCode / IDEA / OpenIDEA 四端同源）。
 *
 * 文件形如 `{ format: 'stock-market-watchlist', version: 1, exportedAt, watchlist: [...] }`；
 * 本端额外携带一个可选 `quoteId`（东财 secid），其它端按未知字段忽略，互导不受影响。
 * @module dsh-stock-market/transfer
 */

import { normalizeItem } from './market.js';

/** 格式标识。 */
export const WATCHLIST_FORMAT = 'stock-market-watchlist';

/** 格式版本。 */
export const WATCHLIST_VERSION = 1;

/** 一次导入允许的最大条目数。 */
export const MAX_ITEMS = 20;

/**
 * 导出交换文档。
 * @param {Array<Record<string, unknown>>} items canonical 自选项。
 * @param {Date} [now] 导出时间。
 * @returns {{ format: string, version: number, exportedAt: string, watchlist: Array<Record<string, unknown>> }} 文档。
 */
export function exportDocument(items, now = new Date()) {
  return {
    format: WATCHLIST_FORMAT,
    version: WATCHLIST_VERSION,
    exportedAt: now.toISOString(),
    watchlist: items.map((item) => {
      const entry = {
        marketType: item.marketType,
        symbol: item.symbol,
        name: item.name,
        showAmplitude: item.showAmplitude === true,
      };
      if (typeof item.quoteId === 'string' && item.quoteId) entry.quoteId = item.quoteId;
      if (typeof item.label === 'string' && item.label) entry.label = item.label;
      return entry;
    }),
  };
}

/**
 * 解析交换文档，宽容处理旧版 `code` 条目与裸数组。
 * @param {unknown} input JSON 对象、JSON 文本或裸数组。
 * @returns {{ items: Array<Record<string, unknown>>, skipped: number, error?: string }} 解析结果；`items` 最多 MAX_ITEMS 条。
 */
export function importDocument(input) {
  const document = typeof input === 'string' ? parseJson(input) : input;
  if (document === null) return { items: [], skipped: 0, error: 'invalid-json' };
  if (document === undefined) return { items: [], skipped: 0, error: 'empty' };

  let rows;
  if (Array.isArray(document)) {
    rows = document;
  } else if (document && typeof document === 'object') {
    if (document.format !== undefined && document.format !== WATCHLIST_FORMAT) {
      return { items: [], skipped: 0, error: 'unknown-format' };
    }
    if (typeof document.version === 'number' && document.version > WATCHLIST_VERSION) {
      return { items: [], skipped: 0, error: 'newer-version' };
    }
    if (!Array.isArray(document.watchlist)) return { items: [], skipped: 0, error: 'missing-watchlist' };
    rows = document.watchlist;
  } else {
    return { items: [], skipped: 0, error: 'missing-watchlist' };
  }

  const items = [];
  let skipped = 0;
  for (const row of rows) {
    if (items.length >= MAX_ITEMS) { skipped += 1; continue; }
    const normalized = normalizeItem(row);
    if (normalized === null) { skipped += 1; continue; }
    items.push(normalized);
  }
  return { items, skipped };
}

/** 内部：JSON 文本解析，失败返回 null。 */
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
