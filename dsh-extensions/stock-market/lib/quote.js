/**
 * 报价解析与格式化（纯函数）。
 *
 * 东财 `ulist.np` 是「扁平字段」响应：`f2` 现价、`f3` 涨跌幅、`f4` 涨跌额、`f12` 代码、
 * `f14` 名称、`f124` 行情时间戳。停牌/无报价时常为字符串 `-`，一律当 null 处理。
 * @module dsh-stock-market/quote
 */

/**
 * 解析批量报价响应。
 * @param {unknown} payload `ulist.np` 的 JSON。
 * @returns {Array<{ quoteId: string, price: number | null, change: number | null, pct: number | null, code: string, market: number | null, name: string, at: number | null, detail: object }>} 行情行。
 *
 * 详情字段：`f17` 今开、`f15` 最高、`f16` 最低、`f18` 昨收、`f5` 成交量、`f6` 成交额、`f7` 振幅。
 */
export function parseQuotes(payload) {
  const diff = payload?.data?.diff;
  if (!Array.isArray(diff)) return [];
  return diff.map((row) => {
    const market = priceValue(row?.f13);
    const code = typeof row?.f12 === 'string' ? row.f12 : '';
    const quoteId = market !== null && code ? `${market}.${code}` : '';
    return {
      quoteId,
      price: priceValue(row?.f2),
      change: priceValue(row?.f4),
      pct: priceValue(row?.f3),
      code,
      market,
      name: typeof row?.f14 === 'string' ? row.f14 : code,
      at: priceValue(row?.f124),
      detail: detailOf(priceValue(row?.f17), priceValue(row?.f15), priceValue(row?.f16), priceValue(row?.f18), priceValue(row?.f5), priceValue(row?.f6), priceValue(row?.f7)),
    };
  });
}

/**
 * 解析分时响应。
 * @param {unknown} payload `trends2` 的 JSON。
 * @returns {{ preClose: number | null, points: Array<{ at: string, price: number, volume: number }> }} 分时序列。
 */
export function parseTrends(payload) {
  const trends = payload?.data?.trends;
  const preClose = priceValue(payload?.data?.preClose);
  if (!Array.isArray(trends)) return { preClose, points: [] };
  const points = [];
  for (const line of trends) {
    if (typeof line !== 'string') continue;
    const [at, price, volume] = line.split(',');
    const value = Number(price);
    if (!at || !Number.isFinite(value)) continue;
    points.push({ at, price: value, volume: Number(volume) || 0 });
  }
  return { preClose, points };
}

/**
 * 解析 suggest 响应。
 * @param {unknown} payload `suggest/get` 的 JSON。
 * @returns {Array<Record<string, unknown>>} 原始候选行。
 */
export function parseSuggest(payload) {
  const rows = payload?.QuotationCodeTable?.Data;
  return Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object') : [];
}

/**
 * 报价数值：数字直接用，字符串 `-` 视为无值。
 * @param {unknown} value 原始字段。
 * @returns {number | null} 数值或 null。
 */
export function priceValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * 行情时间戳 → `HH:MM:SS`（北京时间）。
 * @param {number | null} at 秒级时间戳。
 * @returns {string} 时间文本，无值时为 `--:--:--`。
 */
export function formatQuoteTime(at) {
  if (!Number.isFinite(at) || at === null || at <= 0) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour12: false,
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).format(new Date(at * 1000));
}

/**
 * 价格文本：千元级保留两位，其余最多三位有效小数。
 * @param {number | null} price 价格。
 * @returns {string} 文本，无值时为 `-`。
 */
export function formatPrice(price) {
  if (price === null || price === undefined || !Number.isFinite(price)) return '-';
  const magnitude = Math.abs(price);
  const digits = magnitude >= 10 ? 2 : 3;
  return price.toFixed(digits);
}

/**
 * 涨跌幅文本，带符号。
 * @param {number | null} pct 百分比数值。
 * @returns {string} 例如 `+1.44%`、`-0.65%`、`-`。
 */
export function formatPct(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return '-';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

/**
 * 涨跌方向：`up` 红、`down` 绿、平盘用默认色。
 * @param {number | null} pct 百分比数值。
 * @returns {'up' | 'down' | 'flat' | 'none'} 方向。
 */
export function direction(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return 'none';
  if (pct > 0) return 'up';
  if (pct < 0) return 'down';
  return 'flat';
}

/**
 * 组装详情，振幅缺失时按 (高-低)/昨收 算。
 * @param {number | null} open 今开。
 * @param {number | null} high 最高。
 * @param {number | null} low 最低。
 * @param {number | null} prevClose 昨收。
 * @param {number | null} volume 成交量。
 * @param {number | null} amount 成交额。
 * @param {number | null} amplitude 振幅百分比。
 * @returns {object} 详情。
 */
export function detailOf(open, high, low, prevClose, volume, amount, amplitude) {
  const given = typeof amplitude === 'number' && Number.isFinite(amplitude);
  const computed = given
    ? amplitude
    : (high !== null && low !== null && prevClose !== null && prevClose !== 0
      ? ((high - low) / prevClose) * 100
      : null);
  return { open, high, low, prevClose, volume, amount, amplitude: computed };
}
