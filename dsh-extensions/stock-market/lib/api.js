/**
 * 插件能力层：面板与 Agent 工具共用同一套方法。
 *
 * 两条入口（HTTP RPC 与工具）读同一份自选、同一份缓存，因此「面板 1523 / 工具 1526」不会发生。
 * @module dsh-stock-market/api
 */

import { beijingNow, isMarketOpen } from './session.js';
import { WATCHLIST_FORMAT, exportDocument, importDocument } from './transfer.js';
import { fallbackQuoteId, marketFromQuoteId } from './market.js';
import { direction, formatPct, formatPrice, formatQuoteTime } from './quote.js';

/** 结构化的 RPC 失败。 */
export class ApiError extends Error {
  /**
   * @param {string} code 机器可读的错误码。
   * @param {string} message 说明。
   * @param {number} [status] HTTP 状态码。
   */
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** 计价单位：贵金属按原币（美元/盎司），不做元/克折算。 */
function unitFor(marketType, symbol) {
  switch (marketType) {
    case 'CN': return 'CNY';
    case 'HK': return 'HKD';
    case 'US': return 'USD';
    case 'PM': return symbol === 'AU9999' ? 'CNY/g' : 'USD/oz';
    default: return '';
  }
}

/**
 * 导入时按名称回查 secid：只采信代码对得上的候选，避免「上证指数」被当成平安银行。
 * @param {Array<object>} items canonical 条目。
 * @param {{ resolve: Function }} resolver 解析器。
 * @returns {Promise<{ items: Array<object>, resolved: number }>} 回填后的条目与回查成功数。
 */
async function enrichNames(items, resolver) {
  const enriched = items.map((item) => ({ ...item }));
  let resolved = 0;
  const queue = enriched.filter((item) => typeof item.name === 'string' && item.name !== item.symbol);

  const worker = async () => {
    const task = queue.shift();
    if (task === undefined) return;
    try {
      const result = await resolver.resolve(task.name, { market: task.marketType, limit: 5 });
      const match = result.candidates.find((candidate) => candidate.symbol === task.symbol);
      if (match?.quoteId) {
        task.quoteId = match.quoteId;
        resolved += 1;
      }
    } catch {
      // 回查失败就保留本地规则算出的 secid。
    }
    await worker();
  };

  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  return { items: enriched, resolved };
}

/**
 * 创建能力层。
 * @param {object} deps 依赖。
 * @param {object} deps.store 自选文档存储。
 * @param {import('./quote-service.js').QuoteService} deps.quoteService 行情服务。
 * @param {{ resolve: Function }} deps.resolver 解析器。
 * @param {number} deps.maxItems 自选上限。
 * @param {() => number} [deps.now] 当前毫秒时间戳。

 * @returns {Record<string, Function>} 方法集合。
 */
export function createApi({ store, quoteService, resolver, maxItems, build = '', now = () => Date.now() }) {
  const document = () => store.read();

  /** 自选项 → 需要报价的目标（secid + 市场与代码，兜底源要用后两者）。 */
  const targetsOf = (items) => items.map((item) => ({
    secid: item.quoteId ?? fallbackQuoteId(item.marketType, item.symbol) ?? '',
    marketType: item.marketType,
    symbol: item.symbol,
  }));

  /**
   * 组装行情行：自选 + 报价，缺失报价的条目带 `missing`。
   * @param {Array<object>} items 自选项。
   * @param {{ force?: boolean }} [loadOptions] 是否强制刷新。
   * @returns {Promise<{ asOf: number, rows: Array<object>, stale: boolean, error?: string }>} 结果。
   */
  async function rowsFor(items, loadOptions = {}) {
    const targets = targetsOf(items);
    const result = await quoteService.quotes(targets, loadOptions);
    const bySecid = new Map(result.rows.map((row) => [row.quoteId, row]));
    const { minutes } = beijingNow(new Date(now()));
    const openingAuction = minutes >= 9 * 60 + 15 && minutes <= 9 * 60 + 25;
    const rows = items.map((item, index) => {
      const secid = targets[index].secid;
      const quote = bySecid.get(secid);
      return decorate(item, quote, secid, openingAuction);
    });
    return { asOf: result.asOf, rows, stale: result.stale, ...(result.error ? { error: result.error } : {}) };
  }

  /**
   * 把条目与报价合成一行。
   * @param {object} item 自选项。
   * @param {object | undefined} quote 报价行。
   * @param {string} secid secid。
   * @returns {object} 展示行。
   */
  function decorate(item, quote, secid, openingAuction) {
    // 仅展示层用 0.00% 占位，原始涨跌幅仍是缺失值。
    const pct = quote?.pct ?? null;
    const displayPct = pct ?? (openingAuction && item.marketType === 'CN' ? 0 : null);
    // 用户只给了代码时，自选里的 name 就是代码本身；这时用报价源回填的真名，而不是把代码当名称显示。
    const quoteName = typeof quote?.name === 'string' && quote.name && quote.name !== quote.code ? quote.name : '';
    const name = item.name === item.symbol && quoteName ? quoteName : item.name;
    return {
      quoteId: secid,
      marketType: item.marketType,
      symbol: item.symbol,
      name,
      price: quote?.price ?? null,
      change: quote?.change ?? null,
      pct,
      at: quote?.at ?? null,
      atText: formatQuoteTime(quote?.at ?? null),
      unit: unitFor(item.marketType, item.symbol),
      detail: quote?.detail ?? { open: null, high: null, low: null, prevClose: null, volume: null, amount: null, amplitude: null },
      priceText: formatPrice(quote?.price ?? null),
      pctText: formatPct(displayPct),
      direction: direction(displayPct),
      missing: quote === undefined,
      stale: quote?.stale === true,
    };
  }

  /**
   * 面板首屏：自选、选项、交易时段与上次快照时间。
   * @returns {object} 状态。
   */
  function state() {
    const current = document();
    const clock = beijingNow();
    const openMarkets = ['CN', 'HK', 'US', 'PM'].filter((market) => isMarketOpen(market, clock));
    return {
      format: WATCHLIST_FORMAT,
      watchlist: current.watchlist,
      options: current.options,
      updatedAt: current.updatedAt,
      maxItems,
      build,
      asOf: quoteService.asOf,
      session: { clock: clock.clock, openMarkets, anyOpen: openMarkets.length > 0 },
    };
  }

  /**
   * 自选行情。
   * @param {{ force?: boolean }} [options] `force` 跳过 TTL。
   * @returns {Promise<object>} 结果。
   */
  async function quotes(options = {}) {
    const current = document();
    const loaded = await rowsFor(current.watchlist, { force: options.force === true });
    return { ...loaded, rows: loaded.rows, maxItems };
  }

  /**
   * 指定代码的行情（工具入口）。代码可省，省略时读自选。
   * @param {{ codes?: string[], market?: string }} [input] 输入。
   * @returns {Promise<{ asOf: number, rows: Array<object>, unresolved: Array<object>, stale: boolean, error?: string }>} 结果。
   */
  async function quotesForCodes(input = {}) {
    const codes = Array.isArray(input.codes) ? input.codes.map((code) => String(code).trim()).filter(Boolean) : [];
    if (codes.length === 0) {
      const current = document();
      const loaded = await rowsFor(current.watchlist);
      return { ...loaded, unresolved: [] };
    }
    const items = [];
    const unresolved = [];
    for (const code of codes.slice(0, maxItems)) {
      const found = await resolver.resolve(code, { market: input.market, limit: 1 });
      const candidate = found.candidates[0];
      if (candidate === undefined) {
        unresolved.push({ code, reason: found.error ?? 'no-match' });
        continue;
      }
      items.push({
        marketType: candidate.marketType,
        symbol: candidate.symbol,
        name: candidate.name,
        quoteId: candidate.quoteId ?? fallbackQuoteId(candidate.marketType, candidate.symbol),
        showAmplitude: false,
      });
    }
    const loaded = await rowsFor(items);
    return { ...loaded, unresolved };
  }

  /**
   * 解析关键词为候选。
   * @param {string} keyword 关键词。
   * @param {string} [market] 市场过滤。
   * @returns {Promise<object>} `{ candidates }`。
   */
  async function resolve(keyword, market) {
    const result = await resolver.resolve(keyword, { market, limit: 8 });
    return result;
  }

  /**
   * 添加自选。解析出多条候选时不猜，原样返回候选列表。
   * @param {{ keyword: string, market?: string, quoteId?: string, name?: string }} input 输入。
   * @returns {Promise<object>} 新状态或候选列表。
   */
  async function add(input) {
    const keyword = String(input?.keyword ?? input?.code ?? '').trim();
    if (!keyword) throw new ApiError('empty-keyword', '需要代码、名称或拼音');

    const current = document();
    if (current.watchlist.length >= maxItems) {
      throw new ApiError('watchlist-full', `自选最多 ${maxItems} 条`);
    }

    const resolved = await resolver.resolve(keyword, { market: input?.market, limit: 8 });
    let candidate = resolved.candidates[0];
    if (typeof input?.quoteId === 'string' && input.quoteId.includes('.')) {
      candidate = resolved.candidates.find((row) => row.quoteId === input.quoteId) ?? candidate;
    }
    if (candidate === undefined) throw new ApiError('no-match', `没有匹配「${keyword}」的证券`, 404);
    if (resolved.candidates.length > 1 && typeof input?.quoteId !== 'string') {
      return { ambiguous: true, candidates: resolved.candidates };
    }

    const secid = candidate.quoteId ?? fallbackQuoteId(candidate.marketType, candidate.symbol);
    const item = {
      marketType: candidate.marketType,
      symbol: candidate.symbol,
      name: typeof input?.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 40) : candidate.name,
      quoteId: secid,
      showAmplitude: false,
    };
    if (current.watchlist.some((row) => (row.quoteId ?? fallbackQuoteId(row.marketType, row.symbol)) === secid)) {
      throw new ApiError('already-added', `${item.name} 已在自选`);
    }
    const saved = store.save({ ...current, watchlist: [...current.watchlist, item] });
    quoteService.clear();
    return { state: state(), watchlist: saved.watchlist };
  }

  /**
   * 删除自选。
   * @param {{ quoteId: string }} input 输入。
   * @returns {Promise<object>} 新状态。
   */
  async function remove(input) {
    const secid = String(input?.quoteId ?? '');
    const current = document();
    const watchlist = current.watchlist.filter((row) => (row.quoteId ?? fallbackQuoteId(row.marketType, row.symbol)) !== secid);
    if (watchlist.length === current.watchlist.length) throw new ApiError('not-found', '自选里没有这条', 404);
    store.save({ ...current, watchlist });
    quoteService.clear();
    return { state: state(), watchlist };
  }

  /**
   * 调整顺序。
   * @param {{ quoteId: string, direction: 'up' | 'down' }} input 输入。
   * @returns {Promise<object>} 新状态。
   */
  async function move(input) {
    const secid = String(input?.quoteId ?? '');
    const delta = input?.direction === 'up' ? -1 : 1;
    const current = document();
    const index = current.watchlist.findIndex((row) => (row.quoteId ?? fallbackQuoteId(row.marketType, row.symbol)) === secid);
    if (index < 0) throw new ApiError('not-found', '自选里没有这条', 404);
    const target = index + delta;
    if (target < 0 || target >= current.watchlist.length) return { state: state(), watchlist: current.watchlist };
    const watchlist = [...current.watchlist];
    const [moved] = watchlist.splice(index, 1);
    watchlist.splice(target, 0, moved);
    store.save({ ...current, watchlist });
    return { state: state(), watchlist };
  }

  /**
   * 改用户选项。
   * @param {{ refreshSeconds?: number, defaultMarket?: string }} patch 补丁。
   * @returns {Promise<object>} 新选项。
   */
  async function setOptions(patch) {
    const current = document();
    const options = { ...current.options };
    if (patch?.refreshSeconds !== undefined) {
      const value = Math.round(Number(patch.refreshSeconds));
      if (!Number.isFinite(value)) throw new ApiError('invalid-interval', '刷新间隔必须是数字');
      options.refreshSeconds = Math.min(300, Math.max(5, value));
    }
    if (patch?.defaultMarket !== undefined) {
      if (!['CN', 'HK', 'US', 'PM'].includes(patch.defaultMarket)) throw new ApiError('invalid-market', '未知市场');
      options.defaultMarket = patch.defaultMarket;
    }
    const saved = store.save({ ...current, options });
    return { state: state(), options: saved.options };
  }

  /**
   * 导入 v1 交换文档。
   *
   * 外部端的 canonical 条目没有 secid，而同一代码在不同源口径不同（新浪的 `000001` 是上证指数，
   * 东财的 `0.000001` 是平安银行），所以导入时按名称回查一次，代码对得上才采信 suggest 的 secid。
   * @param {{ text: string }} input 输入。
   * @returns {Promise<{ state: object, imported: number, skipped: number, resolved: number }>} 结果。
   */
  async function importWatchlist(input) {
    const parsed = importDocument(input?.text);
    if (parsed.error) throw new ApiError(parsed.error, `无法导入：${parsed.error}`);
    if (parsed.items.length === 0) throw new ApiError('empty-import', '文档里没有可用的自选');

    const enriched = await enrichNames(parsed.items, resolver);
    const current = document();
    store.save({ ...current, watchlist: enriched.items });
    quoteService.clear();
    return { state: state(), imported: enriched.items.length, skipped: parsed.skipped, resolved: enriched.resolved };
  }

  /**
   * 导出 v1 交换文档。
   * @returns {Promise<object>} 文档。
   */
  async function exportWatchlist() {
    return exportDocument(document().watchlist);
  }

  /**
   * 分时序列。
   *
   * 面板已不再展示分时图，这个能力留给后续图表或 agent 工具使用；RPC 仍可用。
   * @param {string} quoteId secid。
   * @returns {Promise<object>} 分时。
   */
  async function trend(quoteId) {
    const secid = String(quoteId ?? '');
    if (!marketFromQuoteId(secid)) throw new ApiError('invalid-secid', '需要形如 1.600519 的 secid');
    return quoteService.trend(secid);
  }

  return { state, quotes, quotesForCodes, resolve, add, remove, move, setOptions, importWatchlist, exportWatchlist, trend };
}

/**
 * HTTP RPC 分发。
 * @param {ReturnType<typeof createApi>} api 能力层。
 * @param {string} method 方法名。
 * @param {any} params 参数。
 * @returns {Promise<unknown>} 结果。
 */
export async function dispatch(api, method, params = {}) {
  switch (method) {
    case 'state': return api.state();
    case 'quotes': return api.quotes(params ?? {});
    case 'resolve': return api.resolve(String(params?.keyword ?? ''), params?.market);
    case 'add': return api.add(params ?? {});
    case 'remove': return api.remove(params ?? {});
    case 'move': return api.move(params ?? {});
    case 'setOptions': return api.setOptions(params ?? {});
    case 'import': return api.importWatchlist(params ?? {});
    case 'export': return api.exportWatchlist();
    case 'trend': return api.trend(String(params?.quoteId ?? ''));
    default: throw new ApiError('unknown-method', `未知方法 ${method}`, 404);
  }
}
