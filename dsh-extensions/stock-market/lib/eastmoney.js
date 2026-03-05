/**
 * 东方财富公开接口：URL 构造与请求。
 *
 * 只用三个端点：`suggest`（代码/名称/拼音 → secid）、`ulist.np`（批量报价，四市场一次拿）、
 * `trends2`（分时，用于迷你走势）。接口非官方承诺，失败一律抛错，由上层保留上次快照。
 * @module dsh-stock-market/eastmoney
 */

/** 默认端点。 */
export const DEFAULT_ENDPOINTS = Object.freeze({
  quote: 'https://push2.eastmoney.com',
  suggest: 'https://searchapi.eastmoney.com',
  token: 'D43BF722C8E33BDC906FB84D85E326E8',
});

/** 单次批量报价的 secid 上限。 */
export const MAX_SECIDS_PER_REQUEST = 40;

/** 请求超时（毫秒）。 */
const TIMEOUT_MS = 8000;

/** UA：非官方接口，固定且不伪装浏览器版本细节。 */
const USER_AGENT = 'dsh-stock-market/0.1 (+https://github.com/iewiewiew/extensions)';

/**
 * 搜索 URL。
 * @param {string} keyword 关键词。
 * @param {{ suggest?: string, token?: string }} [endpoints] 端点覆盖。
 * @returns {string} URL。
 */
export function buildSuggestUrl(keyword, endpoints = {}) {
  const base = endpoints.suggest ?? DEFAULT_ENDPOINTS.suggest;
  const token = endpoints.token ?? DEFAULT_ENDPOINTS.token;
  const url = new URL('/api/suggest/get', base);
  url.searchParams.set('input', keyword);
  url.searchParams.set('type', '14');
  url.searchParams.set('token', token);
  return url.toString();
}

/**
 * 批量报价 URL。
 * @param {string[]} secids secid 列表。
 * @param {{ quote?: string, token?: string }} [endpoints] 端点覆盖。
 * @returns {string} URL。
 */
export function buildQuoteUrl(secids, endpoints = {}) {
  const base = endpoints.quote ?? DEFAULT_ENDPOINTS.quote;
  const token = endpoints.token ?? DEFAULT_ENDPOINTS.token;
  const url = new URL('/api/qt/ulist.np/get', base);
  url.searchParams.set('fltt', '2');
  url.searchParams.set('secids', secids.join(','));
  // 详情字段必须一并请求，否则 ulist 只回价格与涨跌，悬停卡会全是 `—`：
  // f17 今开、f15 最高、f16 最低、f18 昨收、f5 成交量、f6 成交额、f7 振幅。
  url.searchParams.set('fields', 'f1,f2,f3,f4,f5,f6,f7,f12,f13,f14,f15,f16,f17,f18,f124');
  url.searchParams.set('ut', token);
  return url.toString();
}

/**
 * 分时 URL。
 *
 * 与报价同用 `push2` 主机：实测 `push2his` 会间歇性直接断连，而 `push2` 同时提供 trends2。
 * @param {string} secid secid。
 * @param {{ quote?: string, token?: string }} [endpoints] 端点覆盖。
 * @returns {string} URL。
 */
export function buildTrendUrl(secid, endpoints = {}) {
  const base = endpoints.quote ?? DEFAULT_ENDPOINTS.quote;
  const token = endpoints.token ?? DEFAULT_ENDPOINTS.token;
  const url = new URL('/api/qt/stock/trends2/get', base);
  url.searchParams.set('secid', secid);
  url.searchParams.set('ndays', '1');
  url.searchParams.set('iscr', '0');
  url.searchParams.set('fields1', 'f1,f2,f3,f4,f5,f6,f7,f8');
  url.searchParams.set('fields2', 'f51,f53,f56');
  url.searchParams.set('ut', token);
  return url.toString();
}

/**
 * 取 JSON，带超时与固定 UA。
 * @param {typeof fetch} fetchImpl fetch 实现。
 * @param {string} url 目标。
 * @param {{ signal?: AbortSignal }} [options] 外部取消。
 * @returns {Promise<any>} 解析后的 JSON。
 */
export async function fetchJson(fetchImpl, url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forward = () => controller.abort();
  options.signal?.addEventListener('abort', forward, { once: true });
  try {
    const response = await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`http ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', forward);
  }
}

/**
 * 关键字段缺失即视为接口异常，用于让缓存保留旧快照。
 * @param {unknown} payload 报价响应。
 * @returns {boolean} 是否可用。
 */
export function isUsableQuotePayload(payload) {
  return payload?.data !== undefined && payload?.data !== null;
}
