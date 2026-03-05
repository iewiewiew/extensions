/**
 * HTTP 小工具：JSON 读写、同源校验、请求体上限。
 *
 * 只做同源校验、不依赖宿主的 `connection` 服务：接口给的是公开行情，写入的是本机自选，
 * 跨站脚本带不上同源 `Origin`，所以同源校验足够；而强耦合 connection 会让没有 webServer 的
 * profile 连只读都拿不到。
 * @module dsh-stock-market/http
 */

/** 请求体上限（字节）。 */
const MAX_BODY = 256 * 1024;

/**
 * 判断请求是否来自本页面（同源）。
 *
 * 浏览器跨站 `POST` 一定带 `Origin`；无 `Origin` 的请求只可能来自本机命令行或同源脚本。
 * @param {import('node:http').IncomingMessage} request 请求。
 * @returns {boolean} 是否放行。
 */
export function isSameOrigin(request) {
  const origin = request.headers.origin;
  if (typeof origin !== 'string' || origin === '') return true;
  try {
    const originHost = new URL(origin).host;
    return originHost === request.headers.host;
  } catch {
    return false;
  }
}

/**
 * 写一个 JSON 响应。
 * @param {import('node:http').ServerResponse} response 响应。
 * @param {number} status 状态码。
 * @param {unknown} body 响应体。
 * @returns {void}
 */
export function replyJson(response, status, body) {
  const text = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(text);
}

/**
 * 读 JSON 请求体。
 * @param {import('node:http').IncomingMessage} request 请求。
 * @returns {Promise<any>} 解析结果；超限或非 JSON 时抛错。
 */
export async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('body-too-large');
    chunks.push(chunk);
  }
  if (size === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('invalid-json');
  }
}
