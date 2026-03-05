/**
 * 股市行情 · DeepSeek Harness 插件（Host 半）。
 *
 * 三块：单个行情服务（缓存/合并/退避）、本机自选文档、一条同源 RPC 路由与两个 Agent 工具。
 * 客户端半见 `client.js`。
 * @module dsh-stock-market
 */

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createApi, dispatch, ApiError } from './lib/api.js';
import { DEFAULT_ENDPOINTS } from './lib/eastmoney.js';
import { isSameOrigin, readJsonBody, replyJson } from './lib/http.js';
import { QuoteService } from './lib/quote-service.js';
import { createResolver } from './lib/resolver.js';
import { registerTools } from './lib/tools.js';
import { createWatchlistStore } from './lib/watchlist-store.js';

/** 插件版本，也是重载后是否换了新模块的判断依据。 */
const PLUGIN_VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

/** 路由：所有读写走一条同源 POST。 */
export const RPC_ROUTE = '/dsh-stock-market/rpc';

/** 自选上限的硬上限。 */
const MAX_ITEMS_CAP = 50;

/**
 * DSH home，与其它插件同一套解析规则。
 * @returns {string} 绝对路径。
 */
function dshHome() {
  return process.env.DSH_HOME || join(homedir(), '.dsh');
}

/**
 * 端点覆盖：只保留真正给了值的字段。
 * @param {Record<string, unknown>} config 插件配置。
 * @returns {{ quote?: string, suggest?: string, token?: string }} 端点。
 */
function endpointsOf(config) {
  const endpoints = {};
  if (typeof config?.quoteBase === 'string' && config.quoteBase) endpoints.quote = config.quoteBase;
  if (typeof config?.suggestBase === 'string' && config.suggestBase) endpoints.suggest = config.suggestBase;
  if (typeof config?.suggestToken === 'string' && config.suggestToken) endpoints.token = config.suggestToken;
  return endpoints;
}

/**
 * 插件入口。
 * @param {import('@deepseek-ai/cordis').Context} ctx 插件上下文。
 * @param {Record<string, unknown>} [config] 行配置（`cordis.patch.yml` 的 `config`）。
 * @returns {void}
 */
export function apply(ctx, config = {}) {
  const rawMax = Number(config?.maxItems);
  const maxItems = Number.isFinite(rawMax) ? Math.min(MAX_ITEMS_CAP, Math.max(1, Math.round(rawMax))) : 20;
  const filePath = typeof config?.watchlistPath === 'string' && config.watchlistPath
    ? config.watchlistPath
    : join(dshHome(), 'stock-market', 'watchlist.json');

  const store = createWatchlistStore(filePath, { maxItems });
  const quoteService = new QuoteService({ fetchImpl: fetch, endpoints: endpointsOf(config) });
  const resolver = createResolver({ fetchImpl: fetch, endpoints: endpointsOf(config) });
  const api = createApi({ store, quoteService, resolver, maxItems, build: PLUGIN_VERSION });

  registerTools(ctx, { api, maxItems });

  ctx.inject(['webServer'], (host) => {
    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: RPC_ROUTE,
      handler: (request, response) => handleRpc(api, request, response),
    }, 'dsh-stock-market: rpc'));
  });

  ctx.logger?.info?.(`[dsh-stock-market] watchlist at ${filePath}`);
}

/**
 * RPC 处理器：POST 一个 `{ method, params }`，返回 `{ ok, value }` 或 `{ ok: false, error }`。
 * @param {ReturnType<typeof createApi>} api 能力层。
 * @param {import('node:http').IncomingMessage} request 请求。
 * @param {import('node:http').ServerResponse} response 响应。
 * @returns {Promise<void>} 完成。
 */
export async function handleRpc(api, request, response) {
  if (!isSameOrigin(request)) return replyJson(response, 403, { ok: false, error: { code: 'forbidden', message: 'cross-origin request' } });

  if (request.method === 'GET') {
    return replyJson(response, 200, { ok: true, value: { service: 'dsh-stock-market', build: PLUGIN_VERSION, methods: ['state', 'quotes'] } });
  }
  if (request.method !== 'POST') {
    return replyJson(response, 405, { ok: false, error: { code: 'method-not-allowed', message: request.method ?? 'unknown' } });
  }

  let body;
  try {
    body = await readJsonBody(request);
  } catch (failure) {
    return replyJson(response, 400, { ok: false, error: { code: 'bad-body', message: failure instanceof Error ? failure.message : String(failure) } });
  }

  try {
    const value = await dispatch(api, String(body?.method ?? ''), body?.params ?? {});
    return replyJson(response, 200, { ok: true, value });
  } catch (failure) {
    if (failure instanceof ApiError) {
      return replyJson(response, failure.status, { ok: false, error: { code: failure.code, message: failure.message } });
    }
    return replyJson(response, 500, {
      ok: false,
      error: { code: 'internal', message: failure instanceof Error ? failure.message : String(failure) },
    });
  }
}

/**
 * 端点默认值，客户端半与文档共用。
 */
export const ENDPOINTS = DEFAULT_ENDPOINTS;
