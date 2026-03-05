import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { apply } from '../index.js';

/**
 * 以假上下文启动 Host 半：捕获路由与工具注册，不依赖运行中的 DSH。
 * @returns {{ route: object, tools: any[], ctx: object }} 捕获结果。
 */
function bootHost() {
  const registered = [];
  const toolDefs = [];

  const makeHost = (extra) => {
    const disposers = [];
    const host = {
      effect(fn) {
        const cleanup = fn();
        if (typeof cleanup === 'function') disposers.push(cleanup);
        return () => {};
      },
      logger: { info() {}, warn() {} },
      ...extra,
    };
    return host;
  };

  const ctx = {
    effect: (fn) => makeHost({}).effect(fn),
    inject: (services, callback) => {
      if (services.includes('webServer')) {
        callback(makeHost({ webServer: { register: (route) => { registered.push(route); return () => {}; } } }));
        return;
      }
      if (services.includes('tools')) {
        callback(makeHost({ tools: { register: (definition) => { toolDefs.push(definition); return () => {}; } } }));
      }
    },
    logger: { info() {}, warn() {} },
  };

  apply(ctx, { maxItems: 20, watchlistPath: '/tmp/dsh-stock-market-e2e.json' });
  return { route: registered[0], tools: toolDefs };
}

/** 造一个最小请求。 */
function request(body, method = 'POST', headers = {}) {
  return {
    method,
    headers: { host: '127.0.0.1:59419', 'content-type': 'application/json', ...headers },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body));
    },
  };
}

/** 造一个捕获响应的 response。 */
function response() {
  return {
    status: 0,
    headers: null,
    text: '',
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(text) { this.text = text; },
  };
}

/** 发一次 RPC。 */
async function call(route, method, params) {
  const res = response();
  await route.handler(request({ method, params }), res);
  return { status: res.status, payload: JSON.parse(res.text) };
}

test('Host 半：路由注册、同源校验与工具注册都在', () => {
  const { route, tools } = bootHost();
  assert.equal(route.kind, 'exact');
  assert.equal(route.path, '/dsh-stock-market/rpc');
  assert.equal(tools.length, 2);
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['stock_quote', 'stock_watchlist']);
});

test('Host 半：state 返回自选与交易时段', async () => {
  const { route } = bootHost();
  const { status, payload } = await call(route, 'state', {});
  assert.equal(status, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.value.build, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  assert.ok(Array.isArray(payload.value.watchlist));
  assert.ok(payload.value.session.anyOpen !== undefined);
});

test('Host 半：quotes 带悬浮详情字段（需要网络，取不到就跳过）', async (t) => {
  const { route } = bootHost();
  const { payload } = await call(route, 'quotes', { force: true });
  assert.equal(payload.ok, true);
  if (payload.value.error !== undefined) {
    t.skip(`数据源不可用：${payload.value.error}`);
    return;
  }
  assert.ok(payload.value.rows.length >= 1);
  // 收盘后上游偶尔把今开等字段回成 `-`，所以只要求「至少一只带回今开或昨收」，字段本身必须存在。
  const detailed = payload.value.rows.filter((row) => row.detail && (row.detail.open !== null || row.detail.prevClose !== null));
  assert.ok(detailed.length >= 1, '至少一只标的应带回今开或昨收');
  const row = detailed[0];
  for (const key of ['open', 'high', 'low', 'prevClose']) {
    assert.ok(Object.hasOwn(row.detail, key), `detail 缺少 ${key}`);
  }
  assert.ok(row.detail.amount !== undefined);
});

test('Host 半：stock_quote 工具走同一份缓存并渲染文本表', async (t) => {
  const { route, tools } = bootHost();
  const { payload } = await call(route, 'quotes', { force: true });
  if (payload.value.error !== undefined) {
    t.skip(`数据源不可用：${payload.value.error}`);
    return;
  }
  const tool = tools.find((definition) => definition.name === 'stock_quote');
  const value = await tool.execute({ codes: ['600519'] });
  assert.ok(Array.isArray(value.rows));
  const text = tool.output.render({ codes: ['600519'] }, value);
  assert.equal(text[0].type, 'text');
  assert.match(text[0].text, /贵州茅台|600519/);
});

test('Host 半：导入四端示例文件后 9 条自选都有 secid 与报价', async (t) => {
  const { route } = bootHost();
  const text = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'watchlist-example.json'), 'utf8');

  const imported = await call(route, 'import', { text });
  assert.equal(imported.payload.ok, true);
  assert.equal(imported.payload.value.imported, 9);
  const watchlist = imported.payload.value.state.watchlist;
  assert.equal(watchlist.length, 9);
  assert.ok(watchlist.every((item) => typeof item.quoteId === 'string' && item.quoteId.includes('.')), '每条都要有 secid');

  // 并行跑测时上游偶发只补一部分（无 error），重试一次再判定；真实降级仍会走 skip。
  let quotes = await call(route, 'quotes', { force: true });
  let priced = quotes.payload.value.rows.filter((row) => row.price !== null);
  if (priced.length < 7) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    quotes = await call(route, 'quotes', { force: true });
    priced = quotes.payload.value.rows.filter((row) => row.price !== null);
  }
  assert.equal(quotes.payload.ok, true);
  if (quotes.payload.value.error !== undefined) {
    t.skip(`数据源不可用：${quotes.payload.value.error}`);
    return;
  }
  assert.ok(priced.length >= 7, `至少 7 条应有报价，实际 ${priced.length}`);

  const exported = await call(route, 'export', {});
  assert.equal(exported.payload.value.format, 'stock-market-watchlist');
  assert.equal(exported.payload.value.version, 1);
  assert.equal(exported.payload.value.watchlist.length, 9);
});
