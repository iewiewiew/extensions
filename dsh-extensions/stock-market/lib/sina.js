/**
 * 新浪行情：**兜底**报价源。
 *
 * 东财在密集请求后会直接断连（`Empty reply from server`，实测数分钟内可复现），而此时
 * `hq.sinajs.cn` 仍可用。这里只做一件事：给同一批标的补一份报价，格式按市场分别拆。
 * 名称不采用新浪的（GBK 解码只为容错），自选里已有名字；时区统一按北京时间。
 * @module dsh-stock-market/sina
 */

/** 批量接口；一次最多 20 只，够自选用。 */
const SINIA_URL = 'http://hq.sinajs.cn/list=';

/** 新浪要求带 Referer，这是它对网页的正常要求。 */
const REFERER = 'https://finance.sina.com.cn/';

/** 兜底 UA。 */
const USER_AGENT = 'dsh-stock-market/0.1';

/** 请求超时（毫秒）。 */
const TIMEOUT_MS = 8000;

import { detailOf } from './quote.js';

/**
 * 标的 → 新浪代码。
 *
 * A 股必须看 secid 的市场号而不是代码首位：同样是 `000001`，东财 `1.000001` 是上证指数，
 * `0.000001` 是平安银行。只有拿不到 secid 时才退回代码形态猜测。
 * @param {{ marketType: string, symbol: string, secid?: string }} target 标的。
 * @returns {string | null} 新浪代码。
 */
export function sinaCode({ marketType, symbol, secid }) {
  switch (marketType) {
    case 'CN': {
      if (!/^\d{6}$/.test(symbol)) return null;
      const market = typeof secid === 'string' ? secid.split('.')[0] : '';
      if (market === '1') return `sh${symbol}`;
      if (market === '0') return `sz${symbol}`;
      return `${/^[695]/.test(symbol) ? 'sh' : 'sz'}${symbol}`;
    }
    case 'HK':
      return `hk${symbol.padStart(5, '0')}`;
    case 'US':
      return `gb_${symbol.toLowerCase()}`;
    case 'PM':
      return symbol.toUpperCase() === 'AU9999' ? 'gds_AU9999' : `hf_${symbol.toUpperCase()}`;
    default:
      return null;
  }
}

/**
 * 构造批量 URL。
 * @param {Array<{ marketType: string, symbol: string }>} targets 标的。
 * @returns {string} URL；没有可用代码时为空串。
 */
export function buildSinaUrl(targets) {
  const codes = targets.map(sinaCode).filter((code) => code !== null);
  return codes.length === 0 ? '' : `${SINIA_URL}${codes.join(',')}`;
}

/**
 * 取并解码 GBK 文本。
 * @param {typeof fetch} fetchImpl fetch 实现。
 * @param {string} url 目标。
 * @param {{ signal?: AbortSignal }} [options] 取消。
 * @returns {Promise<string>} 文本。
 */
export async function fetchSinaText(fetchImpl, url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forward = () => controller.abort();
  options.signal?.addEventListener('abort', forward, { once: true });
  try {
    const response = await fetchImpl(url, {
      headers: { referer: REFERER, 'user-agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`http ${response.status}`);
    const buffer = await response.arrayBuffer();
    return new TextDecoder('gbk').decode(buffer);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', forward);
  }
}

/**
 * 解析新浪响应。
 * @param {string} text 响应文本。
 * @param {Array<{ secid: string, marketType: string, symbol: string }>} targets 请求的标的（用于对齐 secid）。
 * @returns {Array<object>} 报价行；无报价的标的被跳过。
 */
export function parseSina(text, targets) {
  const rows = [];
  for (const line of text.split('\n')) {
    const match = line.match(/var hq_str_(\w+)="([^"]*)"/);
    if (match === null) continue;
    const [, code, body] = match;
    if (!body) continue;
    const target = targets.find((item) => sinaCode(item) === code);
    if (target === undefined) continue;
    const fields = body.split(',');
    const row = marketRow(target, fields);
    if (row !== null) rows.push({ ...row, quoteId: target.secid });
  }
  return rows;
}

/**
 * 按市场拆字段。字段位置来自新浪实际响应（各市场不一样，不能统一处理）。
 * @param {{ marketType: string, symbol: string }} target 标的。
 * @param {string[]} fields 逗号切分后的字段。
 * @returns {{ price: number | null, change: number | null, pct: number | null, name: string, at: number | null } | null} 行。
 */
function marketRow(target, fields) {
  const num = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };

  if (target.marketType === 'CN') {
    const price = num(fields[3]);
    const prevClose = num(fields[2]);
    if (price === null) return null;
    const change = prevClose === null || prevClose === 0 ? null : price - prevClose;
    return {
      price,
      change,
      pct: prevClose === null || prevClose === 0 || change === null ? null : (change / prevClose) * 100,
      name: fields[0] ?? '',
      at: beijingStamp(fields[30], fields[31]),
      detail: detailOf(num(fields[1]), num(fields[4]), num(fields[5]), prevClose, num(fields[8]), num(fields[9])),
    };
  }

  if (target.marketType === 'HK') {
    const price = num(fields[6]);
    if (price === null) return null;
    return {
      price,
      change: num(fields[7]),
      pct: num(fields[8]),
      name: fields[1] ?? '',
      at: null,
      detail: detailOf(num(fields[2]), num(fields[4]), num(fields[5]), num(fields[3]), num(fields[12]), num(fields[11])),
    };
  }

  if (target.marketType === 'US') {
    const price = num(fields[1]);
    if (price === null) return null;
    const stamp = typeof fields[3] === 'string' ? fields[3] : '';
    return {
      price,
      change: num(fields[4]),
      pct: num(fields[2]),
      name: fields[0] ?? '',
      at: stampToSeconds(stamp),
      detail: detailOf(num(fields[5]), num(fields[6]), num(fields[7]), num(fields[5]), num(fields[10]), null),
    };
  }

  if (target.marketType === 'PM') {
    const price = num(fields[0]);
    if (target.symbol.toUpperCase() === 'AU9999') {
      const prevClose = num(fields[7]);
      if (price === null) return null;
      const change = prevClose === null || prevClose === 0 ? null : price - prevClose;
      return {
        price, change, pct: change === null ? null : change / prevClose * 100,
        name: fields[13] ?? '', at: beijingStamp(fields[12], fields[6]),
        detail: detailOf(num(fields[2]), num(fields[4]), num(fields[5]), prevClose, num(fields[9]), null),
      };
    }
    const prevClose = num(fields[1]);
    if (price === null) return null;
    const change = prevClose === null || prevClose === 0 ? null : price - prevClose;
    return {
      price,
      change,
      pct: prevClose === null || prevClose === 0 || change === null ? null : (change / prevClose) * 100,
      name: fields[13] ?? '',
      at: beijingStamp(fields[12], fields[6]),
      // 外盘字段对照（同一分钟与东财 122.XAU 对比确认）：[4] 日高、[5] 日低、[7] 昨收、[8] 今开；
      // [1] 与 [7] 通常相同，取 [7] 作昨收。
      detail: detailOf(num(fields[8]), num(fields[4]), num(fields[5]), num(fields[7]) ?? prevClose, null, null),
    };
  }

  return null;
}

/**
 * `2026-12-09 15:34:58` → 秒级时间戳（按北京时间）。
 * @param {string} stamp 文本。
 * @returns {number | null} 时间戳。
 */
function stampToSeconds(stamp) {
  const match = /^(\d{4}-\d{2}-\d{2})[ ]+(\d{2}:\d{2}:\d{2})/.exec(stamp ?? '');
  if (match === null) return null;
  const parsed = Date.parse(`${match[1]}T${match[2]}+08:00`);
  return Number.isFinite(parsed) ? Math.round(parsed / 1000) : null;
}

/**
 * 日期 + 时间字段 → 秒级时间戳。
 * @param {string | undefined} date `YYYY-MM-DD`。
 * @param {string | undefined} time `HH:MM:SS`。
 * @returns {number | null} 时间戳。
 */
function beijingStamp(date, time) {
  return stampToSeconds(`${date ?? ''} ${time ?? ''}`);
}
