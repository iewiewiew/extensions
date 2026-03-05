/**
 * 行情服务：单一上游通道、single-flight 合并、时段相关 TTL、失败指数退避。
 *
 * 主源东财，回落新浪：东财在密集请求后会直接断连（实测 `Empty reply from server`），
 * 而新浪的 `hq.sinajs.cn` 仍可用，所以同一批标的先试东财、补齐不了的再用新浪补一份。
 * 面板轮询与 Agent 工具读的是同一份缓存；失败保留旧快照并带 `asOf`，绝不返回空数组。
 * @module dsh-stock-market/quote-service
 */

import { buildQuoteUrl, buildTrendUrl, fetchJson, isUsableQuotePayload } from './eastmoney.js';
import { buildSinaUrl, fetchSinaText, parseSina } from './sina.js';
import { parseQuotes, parseTrends } from './quote.js';
import { isMarketOpen, beijingNow } from './session.js';
import { marketFromQuoteId } from './market.js';

/** 交易时段的报价 TTL（毫秒）。 */
export const TTL_OPEN = 5000;

/** 非交易时段的报价 TTL（毫秒）。 */
export const TTL_CLOSED = 60000;

/** 分时缓存 TTL（毫秒）。 */
const TTL_TREND = 60000;

/** 退避阶梯（毫秒）。 */
const BACKOFF = [5000, 10000, 30000, 60000];

/**
 * 行情服务。
 */
export class QuoteService {
  /**
   * @param {object} options 依赖注入。
   * @param {typeof fetch} options.fetchImpl fetch 实现。
   * @param {{ quote?: string, suggest?: string, token?: string }} [options.endpoints] 端点覆盖。
   * @param {() => number} [options.now] 时钟（测试用）。
   */
  constructor({ fetchImpl, endpoints = {}, now = () => Date.now() }) {
    this.fetchImpl = fetchImpl;
    this.endpoints = endpoints;
    this.now = now;
    /** @type {Map<string, { row: object, at: number, source: string }>} */
    this.quoteCache = new Map();
    /** @type {Map<string, { value: object, at: number }>} */
    this.trendCache = new Map();
    /** @type {Map<string, Promise<unknown>>} */
    this.inFlight = new Map();
    this.failures = 0;
    this.nextRetryAt = 0;
    /** 最近一次成功响应的快照时间。 */
    this.asOf = 0;
    this.lastError = null;
  }

  /**
   * 取一组标的的行情。
   * @param {Array<{ secid: string, marketType: string, symbol: string }>} targets 标的（按自选顺序）。
   * @param {{ force?: boolean }} [options] `force` 跳过 TTL，但仍走 single-flight。
   * @returns {Promise<{ rows: Array<object>, asOf: number, stale: boolean, error?: string, source?: string }>} 行情行（缺失项被跳过）。
   */
  async quotes(targets, options = {}) {
    const items = targets.filter((target) => typeof target?.secid === 'string' && target.secid.includes('.'));
    if (items.length === 0) return { rows: [], asOf: this.asOf, stale: false };

    const clock = beijingNow();
    const open = items.some((item) => isMarketOpen(marketFromQuoteId(item.secid) ?? 'PM', clock));
    const ttl = open ? TTL_OPEN : TTL_CLOSED;
    const timestamp = this.now();

    const missing = items.filter((item) => {
      const entry = this.quoteCache.get(item.secid);
      if (entry === undefined) return true;
      return options.force === true || timestamp - entry.at > ttl;
    });

    let error;
    if (missing.length > 0) {
      if (timestamp < this.nextRetryAt) {
        error = this.lastError ?? 'backoff';
      } else {
        const outcome = await this.load(missing);
        if (outcome.error === undefined) {
          this.failures = 0;
          this.nextRetryAt = 0;
          this.lastError = null;
        } else {
          this.failures += 1;
          this.lastError = outcome.error;
          error = outcome.error;
          this.nextRetryAt = this.now() + BACKOFF[Math.min(this.failures - 1, BACKOFF.length - 1)];
        }
      }
    }

    const rows = [];
    for (const item of items) {
      const entry = this.quoteCache.get(item.secid);
      if (entry !== undefined) rows.push({ ...entry.row, stale: options.force !== true && this.now() - entry.at > ttl });
    }
    return {
      rows,
      asOf: this.asOf,
      stale: error !== undefined,
      ...(error !== undefined ? { error } : {}),
    };
  }

  /**
   * 补齐缺失标的：先东财，剩下的用新浪补。
   * @param {Array<{ secid: string, marketType: string, symbol: string }>} items 缺失标的。
   * @returns {Promise<{ error?: string }>} 两次尝试后的结果。
   */
  async load(items) {
    const startedAt = this.now();
    let primary = '';
    try {
      await this.fetchQuotes(items);
    } catch (failure) {
      primary = failure instanceof Error ? failure.message : String(failure);
    }

    // 过期条目仍在缓存里，所以判断「补齐没有」要看这次有没有写新值，而不是有没有键。
    const stillMissing = items.filter((item) => {
      const entry = this.quoteCache.get(item.secid);
      return entry === undefined || entry.at < startedAt;
    });
    if (stillMissing.length === 0) return {};

    try {
      await this.fetchSina(stillMissing);
      return {};
    } catch (failure) {
      const fallback = failure instanceof Error ? failure.message : String(failure);
      return { error: primary ? `${primary} / sina: ${fallback}` : fallback };
    }
  }

  /**
   * 取一只标的的分时。
   * @param {string} secid secid。
   * @returns {Promise<{ preClose: number | null, points: Array<{ at: string, price: number, volume: number }>, error?: string }>} 分时。
   */
  async trend(secid) {
    if (!secid || !secid.includes('.')) return { preClose: null, points: [], error: 'invalid-secid' };
    const cached = this.trendCache.get(secid);
    if (cached !== undefined && this.now() - cached.at <= TTL_TREND) return cached.value;
    try {
      const value = await this.once(`trend:${secid}`, async () => {
        const payload = await fetchJson(this.fetchImpl, buildTrendUrl(secid, this.endpoints));
        const parsed = parseTrends(payload);
        const shaped = { preClose: parsed.preClose, points: parsed.points };
        this.trendCache.set(secid, { value: shaped, at: this.now() });
        return shaped;
      });
      return value;
    } catch (failure) {
      if (cached !== undefined) return cached.value;
      return { preClose: null, points: [], error: failure instanceof Error ? failure.message : String(failure) };
    }
  }

  /**
   * 东财批量报价（single-flight：同一批并发只打一次上游）。
   * @param {Array<{ secid: string }>} items 标的。
   * @returns {Promise<void>} 完成后缓存已填充。
   */
  fetchQuotes(items) {
    const secids = items.map((item) => item.secid);
    return this.once(`quotes:${secids.join(',')}`, async () => {
      const payload = await fetchJson(this.fetchImpl, buildQuoteUrl(secids, this.endpoints));
      if (!isUsableQuotePayload(payload)) throw new Error('empty-quote-payload');
      const timestamp = this.now();
      let filled = 0;
      for (const row of parseQuotes(payload)) {
        // 上游盘前可能用 0 占位，保留原缓存并让新浪尝试补齐。
        if (!row.quoteId || row.price === null || row.price === 0) continue;
        this.quoteCache.set(row.quoteId, { row, at: timestamp, source: 'eastmoney' });
        filled += 1;
      }
      if (filled === 0) throw new Error('empty-quote-payload');
      this.asOf = timestamp;
    });
  }

  /**
   * 新浪批量报价（兜底）。
   * @param {Array<{ secid: string, marketType: string, symbol: string }>} items 标的。
   * @returns {Promise<void>} 完成后缓存已填充。
   */
  fetchSina(items) {
    const url = buildSinaUrl(items);
    if (!url) return Promise.reject(new Error('no-sina-codes'));
    return this.once(`sina:${url}`, async () => {
      const text = await fetchSinaText(this.fetchImpl, url);
      const timestamp = this.now();
      let filled = 0;
      for (const row of parseSina(text, items)) {
        if (row.price === null || row.price === 0) continue;
        this.quoteCache.set(row.quoteId, {
          row: {
            quoteId: row.quoteId,
            code: row.quoteId.split('.')[1] ?? '',
            market: Number(row.quoteId.split('.')[0]),
            name: row.name,
            price: row.price,
            change: row.change,
            pct: row.pct,
            at: row.at,
            detail: row.detail,
          },
          at: timestamp,
          source: 'sina',
        });
        filled += 1;
      }
      if (filled === 0) throw new Error('sina-empty');
      this.asOf = timestamp;
    });
  }

  /**
   * 同一键的并发调用合并为一次执行。
   * @template T
   * @param {string} key 键。
   * @param {() => Promise<T>} run 执行体。
   * @returns {Promise<T>} 结果。
   */
  async once(key, run) {
    const existing = this.inFlight.get(key);
    if (existing !== undefined) return /** @type {Promise<T>} */ (existing);
    const promise = run().finally(() => {
      if (this.inFlight.get(key) === promise) this.inFlight.delete(key);
    });
    this.inFlight.set(key, promise);
    return promise;
  }

  /** 清空缓存（自选变更后调用，避免旧行残留）。 */
  clear() {
    this.quoteCache.clear();
    this.trendCache.clear();
    this.failures = 0;
    this.nextRetryAt = 0;
  }
}
