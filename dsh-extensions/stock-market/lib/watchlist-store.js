/**
 * 自选股文档：`$DSH_HOME/stock-market/watchlist.json`，原子写。
 *
 * 只存本机用户态（自选、排序、刷新间隔），不写 profile 的 `cordis.patch.yml`——那份文件归用户，
 * 还夹着别的插件的行与注释。所有字段都在读取时兜底，手改坏一处不应让插件起不来。
 * @module dsh-stock-market/watchlist-store
 */

import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** 本插件自有文档标识（不是四端交换格式）。 */
const DOCUMENT_FORMAT = 'dsh-stock-market-watchlist';

/** 文档版本。 */
const DOCUMENT_VERSION = 1;

/** 刷新间隔允许范围（秒）。 */
export const REFRESH_RANGE = [5, 300];

/** 首次打开时的示例自选（secid 用东财口径：上证指数是 1.000001，0.000001 是平安银行）。 */
const SEEDS = [
  { marketType: 'CN', symbol: '000001', name: '上证指数', quoteId: '1.000001', showAmplitude: false },
  { marketType: 'CN', symbol: '600519', name: '贵州茅台', quoteId: '1.600519', showAmplitude: false },
  { marketType: 'HK', symbol: '00700', name: '腾讯控股', quoteId: '116.00700', showAmplitude: false },
  { marketType: 'PM', symbol: 'XAU', name: '伦敦金', quoteId: '122.XAU', showAmplitude: false },
];

/**
 * 默认文档。
 * @param {Date} [now] 时间。
 * @returns {{ format: string, version: number, updatedAt: string, options: object, watchlist: Array<object> }} 文档。
 */
export function defaultDocument(now = new Date()) {
  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    updatedAt: now.toISOString(),
    options: { refreshSeconds: 15, defaultMarket: 'CN' },
    watchlist: SEEDS.map((item) => ({ ...item })),
  };
}

/**
 * 归一文档：补齐字段、裁剪越界值，丢弃无法识别的条目。
 * @param {unknown} raw 磁盘或调用方给出的文档。
 * @param {{ maxItems?: number, now?: Date }} [options] 上限与时间。
 * @returns {{ format: string, version: number, updatedAt: string, options: object, watchlist: Array<object> }} 文档。
 */
export function normalizeDocument(raw, options = {}) {
  const maxItems = options.maxItems ?? 20;
  const fallback = defaultDocument(options.now ?? new Date());
  if (!raw || typeof raw !== 'object') return fallback;
  const source = /** @type {Record<string, any>} */ (raw);

  const watchlist = [];
  const seen = new Set();
  for (const item of Array.isArray(source.watchlist) ? source.watchlist : []) {
    const entry = sanitizeItem(item);
    if (entry === null) continue;
    const key = entry.quoteId ?? `${entry.marketType}:${entry.symbol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    watchlist.push(entry);
    if (watchlist.length >= maxItems) break;
  }

  const refreshRaw = Number(source.options?.refreshSeconds);
  const refreshSeconds = Number.isFinite(refreshRaw)
    ? Math.min(REFRESH_RANGE[1], Math.max(REFRESH_RANGE[0], Math.round(refreshRaw)))
    : fallback.options.refreshSeconds;
  const defaultMarket = ['CN', 'HK', 'US', 'PM'].includes(source.options?.defaultMarket)
    ? source.options.defaultMarket
    : fallback.options.defaultMarket;

  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : fallback.updatedAt,
    options: { refreshSeconds, defaultMarket },
    watchlist: watchlist.length > 0 || source.watchlist !== undefined ? watchlist : fallback.watchlist,
  };
}

/**
 * 创建存储。
 * @param {string} filePath 文档路径。
 * @param {{ maxItems?: number }} [options] 上限。
 * @returns {{ path: string, read: () => object, save: (document: unknown) => object, mutate: (fn: (document: any) => any) => object }} 存储。
 */
export function createWatchlistStore(filePath, options = {}) {
  const maxItems = options.maxItems ?? 20;

  const read = () => {
    try {
      const text = readFileSync(filePath, 'utf8');
      return normalizeDocument(JSON.parse(text), { maxItems });
    } catch {
      // 文件不存在、权限不足、JSON 坏了：都退回默认文档，不阻塞启动。
      return defaultDocument();
    }
  };

  const save = (candidate) => {
    const document = normalizeDocument(candidate, { maxItems, now: new Date() });
    document.updatedAt = new Date().toISOString();
    mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 });
    const tmp = `${filePath}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(document, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, filePath);
    try {
      chmodSync(filePath, 0o600);
    } catch {
      // Windows 上 chmod 无意义，忽略。
    }
    return document;
  };

  const mutate = (fn) => {
    const document = read();
    const next = fn(document) ?? document;
    return save(next);
  };

  return { path: filePath, read, save, mutate };
}

/**
 * 单条自选项的兜底清洗。
 * @param {unknown} item 原始条目。
 * @returns {Record<string, unknown> | null} 干净条目。
 */
function sanitizeItem(item) {
  if (!item || typeof item !== 'object') return null;
  const source = /** @type {Record<string, unknown>} */ (item);
  const marketType = typeof source.marketType === 'string' ? source.marketType : '';
  if (!['CN', 'HK', 'US', 'PM'].includes(marketType)) return null;
  const symbol = typeof source.symbol === 'string' ? source.symbol.trim() : '';
  if (!symbol) return null;
  const entry = {
    marketType,
    symbol,
    name: typeof source.name === 'string' && source.name.trim() ? source.name.slice(0, 40) : symbol,
    showAmplitude: source.showAmplitude === true,
  };
  if (typeof source.quoteId === 'string' && source.quoteId.includes('.')) entry.quoteId = source.quoteId;
  if (typeof source.label === 'string' && source.label.trim()) entry.label = source.label.slice(0, 20);
  return entry;
}
