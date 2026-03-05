/**
 * 代码/名称/拼音解析：名称与字母代码走 suggest（`QuoteID` 即 secid），数字代码走本地规则。
 *
 * 关键一点：suggest 会把**板块**（`Classify: 'BK'`）当首条返回，例如输入「银行」得到 `90.BK0475`。
 * 盲取首条会让 agent 把板块指数当个股报价，所以这里默认过滤非证券分类，并如实返回候选列表。
 * @module dsh-stock-market/resolver
 */

import { buildSuggestUrl, fetchJson } from './eastmoney.js';
import { parseSuggest } from './quote.js';
import { fallbackQuoteId, guessSymbol, itemFromSuggest, NON_SECURITY_CLASSIFY } from './market.js';

/** suggest 结果的缓存时长（毫秒）。 */
const CACHE_MS = 10 * 60 * 1000;

/**
 * 创建解析器。
 * @param {object} options 依赖。
 * @param {typeof fetch} options.fetchImpl fetch 实现。
 * @param {{ suggest?: string, token?: string }} [options.endpoints] 端点覆盖。
 * @param {() => number} [options.now] 时钟。
 * @returns {{ resolve: (keyword: string, options?: { market?: string, limit?: number }) => Promise<{ candidates: Array<object>, error?: string }> }} 解析器。
 */
export function createResolver({ fetchImpl, endpoints = {}, now = () => Date.now() }) {
  /** @type {Map<string, { candidates: Array<object>, at: number }>} */
  const cache = new Map();

  /**
   * 解析关键词。
   * @param {string} keyword 代码、名称或拼音。
   * @param {{ market?: string, limit?: number }} [options] 市场过滤与候选上限。
   * @returns {Promise<{ candidates: Array<object>, error?: string }>} 候选（已按市场过滤，最多 limit 条）。
   */
  async function resolve(keyword, options = {}) {
    const text = String(keyword ?? '').trim();
    const limit = Math.min(options.limit ?? 8, 20);
    if (!text) return { candidates: [], error: 'empty-keyword' };

    const guessed = guessSymbol(text);
    const useNetwork = needsSuggest(text);

    if (guessed !== null && (!useNetwork || guessed.symbol === 'AU9999' && guessed.marketType === 'PM')) {
      const candidate = directCandidate(guessed, guessed.marketType === 'PM' && guessed.symbol === 'AU9999' ? '国内金价' : text);
      if (options.market && options.market !== candidate.marketType) return { candidates: [], error: 'no-match' };
      return { candidates: [candidate] };
    }

    const cached = cache.get(text);
    if (cached !== undefined && now() - cached.at <= CACHE_MS) {
      return finish(cached.candidates, options, limit);
    }

    try {
      const payload = await fetchJson(fetchImpl, buildSuggestUrl(text, endpoints));
      const candidates = [];
      for (const row of parseSuggest(payload)) {
        const classify = typeof row.Classify === 'string' ? row.Classify : '';
        if (NON_SECURITY_CLASSIFY.has(classify)) continue;
        const item = itemFromSuggest(row, options.market);
        if (item === null) continue;
        candidates.push({ marketType: item.marketType, symbol: item.symbol, name: item.name, quoteId: item.quoteId, classify });
      }
      cache.set(text, { candidates, at: now() });
      return finish(candidates, options, limit);
    } catch (failure) {
      // 接口不可用时退回本地规则：至少让「输入完整代码」这条路继续可用。
      if (guessed !== null) {
        const candidate = directCandidate(guessed, text);
        if (options.market && options.market !== candidate.marketType) return { candidates: [], error: 'no-match' };
        return { candidates: [candidate], error: 'suggest-unavailable' };
      }
      return { candidates: [], error: failure instanceof Error ? failure.message : 'suggest-unavailable' };
    }
  }

  return { resolve };
}

/**
 * 该输入是否必须先问 suggest：中文名称、拼音、纯字母代码（交易所号只有 suggest 能确定）。
 * @param {string} text 输入。
 * @returns {boolean} 是否需要联网解析。
 */
export function needsSuggest(text) {
  if (/[\u4e00-\u9fa5]/.test(text)) return true;
  return /^[A-Za-z][A-Za-z0-9]{0,5}$/.test(text);
}

/**
 * 过滤市场并截断。
 * @param {Array<object>} candidates 候选。
 * @param {{ market?: string, limit?: number }} options 选项。
 * @param {number} limit 上限。
 * @returns {{ candidates: Array<object>, error?: string }} 结果。
 */
function finish(candidates, options, limit) {
  const filtered = options.market
    ? candidates.filter((candidate) => candidate.marketType === options.market)
    : candidates;
  if (filtered.length === 0) return { candidates: [], error: 'no-match' };
  return { candidates: filtered.slice(0, limit) };
}

/**
 * 由本地规则直接给出的候选（此时 secid 是确定性的，不联网）。
 * @param {{ marketType: string, symbol: string }} guessed 猜测结果。
 * @param {string} name 展示名。
 * @returns {{ marketType: string, symbol: string, name: string, quoteId: string | null, classify: string }} 候选。
 */
function directCandidate(guessed, name) {
  return {
    marketType: guessed.marketType,
    symbol: guessed.symbol,
    name,
    quoteId: fallbackQuoteId(guessed.marketType, guessed.symbol),
    classify: '',
  };
}
