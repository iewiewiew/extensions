import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os'; 
import { join } from 'node:path';

import { QuoteService } from '../lib/quote-service.js';
import { createResolver } from '../lib/resolver.js';
import { createApi } from '../lib/api.js';
import { createWatchlistStore, defaultDocument, normalizeDocument } from '../lib/watchlist-store.js';

/** 造一个最小的 fetch 替身。 */
function fakeFetch(payload, { fail = false } = {}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    if (fail) throw new Error('network down');
    return { ok: true, json: async () => payload };
  };
  impl.calls = calls;
  return impl;
}

const SINA_TEXT = 'var hq_str_sh600519="贵州茅台,1510.000,1502.000,1523.000,1529.500,1503.100,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-09,15:34:58,00";\n';

const QUOTE_PAYLOAD = {
  data: {
    diff: [
      { f2: 1502, f3: 1.4, f4: 21, f12: '600519', f13: 1, f14: '贵州茅台', f124: 1796802070 },
      { f2: 3766, f3: 0.19, f4: 7, f12: 'XAU', f13: 122, f14: '黄金/美元', f124: 1796802070 },
    ],
  },
};

test('缓存命中不重复打上游，TTL 到点才重取', async () => {
  let now = 1000;
  const fetchImpl = fakeFetch(QUOTE_PAYLOAD);
  const service = new QuoteService({ fetchImpl, now: () => now });
  const targets = [{ secid: '1.600519' }];

  await service.quotes(targets);
  assert.equal(fetchImpl.calls.length, 1);

  now += 100;
  await service.quotes(targets);
  assert.equal(fetchImpl.calls.length, 1, '交易时段 TTL 内不再请求');

  now += 100000;
  await service.quotes(targets);
  assert.equal(fetchImpl.calls.length, 2, '过了 TTL 重新请求');
});

test('并发同批请求合并成一次上游（single-flight）', async () => {
  const fetchImpl = fakeFetch(QUOTE_PAYLOAD);
  const service = new QuoteService({ fetchImpl });
  const targets = [{ secid: '1.600519' }, { secid: '122.XAU' }];
  await Promise.all([service.quotes(targets), service.quotes(targets), service.quotes(targets)]);
  assert.equal(fetchImpl.calls.length, 1);
});

test('上游失败保留旧快照并带 error，退避期间不再打', async () => {
  let now = 1000;
  const target = { secid: '1.600519', marketType: 'CN', symbol: '600519' };
  const good = fakeFetch(QUOTE_PAYLOAD);
  const service = new QuoteService({ fetchImpl: good, now: () => now });
  await service.quotes([target]);

  const broken = fakeFetch(QUOTE_PAYLOAD, { fail: true });
  service.fetchImpl = broken;
  now += 100000;
  const failed = await service.quotes([target]);
  assert.equal(failed.stale, true);
  assert.match(failed.error, /network down /);
  assert.equal(failed.rows.length, 1, '旧快照还在');
  assert.equal(failed.rows[0].price, 1502);

  assert.equal(broken.calls.length, 2, '东财失败后还会试一次新浪');
  const duringBackoff = await service.quotes([target]);
  assert.equal(broken.calls.length, 2, '退避期内不再请求');
  assert.match(duringBackoff.error, /network down /);
});

test('resolver 过滤板块，名称命中多条时返回全部候选', async () => {
  const fetchImpl = fakeFetch({
    QuotationCodeTable: {
      Data: [
        { Code: 'BK0475', Name: '银行Ⅱ', QuoteID: '90.BK0475', Classify: 'BK' },
        { Code: '000001', Name: '平安银行', QuoteID: '0.000001', Classify: 'AStock' },
        { Code: '601318', Name: '中国平安', QuoteID: '1.601318', Classify: 'AStock' },
      ],
    },
  });
  const resolver = createResolver({ fetchImpl });
  const result = await resolver.resolve('平安');
  assert.equal(result.candidates.length, 2, '板块被过滤');
  assert.deepEqual(result.candidates.map((row) => row.symbol), ['000001', '601318']);
});

test('国内黄金通过本地映射解析，无需 suggest', async () => {
  const resolver = createResolver({ fetchImpl: async () => { throw new Error('unexpected fetch'); } });
  for (const input of ['AU9999', '118.AU9999', 'gds_AU9999', '黄金9999', '国内金价']) {
    const result = await resolver.resolve(input, { market: 'PM' });
    assert.equal(result.candidates[0].quoteId, '118.AU9999');
    assert.equal(result.candidates[0].symbol, 'AU9999');
    assert.equal(result.candidates[0].marketType, 'PM');
  }
});

test('resolver 对纯数字代码不联网', async () => {
  const fetchImpl = fakeFetch({}, { fail: true });
  const resolver = createResolver({ fetchImpl });
  const result = await resolver.resolve('600519');
  assert.equal(fetchImpl.calls.length, 0);
  assert.equal(result.candidates[0].quoteId, '1.600519');
});

test('resolver 接口不可用时退回本地规则', async () => {
  const fetchImpl = fakeFetch({}, { fail: true });
  const resolver = createResolver({ fetchImpl });
  const result = await resolver.resolve('AAPL');
  assert.equal(result.error, 'suggest-unavailable');
  assert.equal(result.candidates[0].marketType, 'US');
});

test('add 命中多条返回候选，指定 quoteId 后落库', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-stock-market-'));
  const store = createWatchlistStore(join(dir, 'watchlist.json'));
  const resolver = {
    resolve: async () => ({
      candidates: [
        { marketType: 'CN', symbol: '000001', name: '平安银行', quoteId: '0.000001' },
        { marketType: 'CN', symbol: '601318', name: '中国平安', quoteId: '1.601318' },
      ],
    }),
  };
  const service = new QuoteService({ fetchImpl: fakeFetch(QUOTE_PAYLOAD) });
  const api = createApi({ store, quoteService: service, resolver, maxItems: 20 });

  const first = await api.add({ keyword: '平安' });
  assert.equal(first.ambiguous, true);
  assert.equal(first.candidates.length, 2);

  const saved = await api.add({ keyword: '平安', quoteId: '0.000001' });
  assert.equal(saved.state.watchlist.length, defaultDocument().watchlist.length + 1);
  assert.equal(saved.state.watchlist.at(-1).name, '平安银行');

  await assert.rejects(api.add({ keyword: '平安', quoteId: '0.000001' }), /已在自选/);
});

test('remove / move / setOptions 都落盘且裁剪越界值', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-stock-market-'));
  const file = join(dir, 'watchlist.json');
  const store = createWatchlistStore(file);
  const service = new QuoteService({ fetchImpl: fakeFetch(QUOTE_PAYLOAD) });
  const api = createApi({ store, quoteService: service, resolver: { resolve: async () => ({ candidates: [] }) }, maxItems: 20 });

  const state0 = api.state();
  const firstId = state0.watchlist[0].quoteId;

  const moved = await api.move({ quoteId: firstId, direction: 'down' });
  assert.equal(moved.state.watchlist[1].quoteId, firstId);

  const removed = await api.remove({ quoteId: firstId });
  assert.equal(removed.state.watchlist.length, state0.watchlist.length - 1);

  const options = await api.setOptions({ refreshSeconds: 2, defaultMarket: 'HK' });
  assert.equal(options.state.options.refreshSeconds, 5, '下限裁剪到 5');
  assert.equal(options.state.options.defaultMarket, 'HK');

  const document = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(document.options.refreshSeconds, 5);
  const mode = statSync(file).mode & 0o777;
  assert.equal(mode, 0o600);
});

test('watchlist 文档坏掉时退回默认，不抛错', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-stock-market-'));
  const file = join(dir, 'broken.json');
  const store = createWatchlistStore(file);
  assert.equal(store.read().watchlist.length, defaultDocument().watchlist.length);
  assert.equal(normalizeDocument(null).options.refreshSeconds, 15);
});

test('导入外部文档时按名称回查 secid（上证指数 000001 → 1.000001）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-stock-market-'));
  const file = join(dir, 'watchlist.json');
  const store = createWatchlistStore(file);
  const resolver = {
    resolve: async (name) => ({
      candidates: name === '上证指数'
        ? [{ marketType: 'CN', symbol: '000001', name: '上证指数', quoteId: '1.000001' }]
        : [{ marketType: 'PM', symbol: 'XAU', name: '国际金价', quoteId: '122.XAU' }],
    }),
  };
  const api = createApi({ store, quoteService: new QuoteService({ fetchImpl: fakeFetch(QUOTE_PAYLOAD) }), resolver, maxItems: 20 });
  const result = await api.importWatchlist({
    text: JSON.stringify({
      format: 'stock-market-watchlist', version: 1,
      watchlist: [
        { marketType: 'CN', symbol: '000001', name: '上证指数' },
        { marketType: 'PM', symbol: 'XAU', name: '国际金价' },
      ],
    }),
  });
  assert.equal(result.imported, 2);
  assert.equal(result.resolved, 2);
  assert.equal(result.state.watchlist[0].quoteId, '1.000001');
  assert.equal(result.state.watchlist[1].quoteId, '122.XAU');
});


test('东财失败时用新浪兜底，价格仍能落地', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.includes('hq.sinajs.cn')) {
      return { ok: true, arrayBuffer: async () => Buffer.from(new TextEncoder().encode(SINA_TEXT)) };
    }
    throw new Error('empty reply');
  };
  const service = new QuoteService({ fetchImpl });
  const result = await service.quotes([{ secid: '1.600519', marketType: 'CN', symbol: '600519' }]);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].price, 1523);
  assert.ok(Math.abs(result.rows[0].pct - 1.4) < 0.01);
  assert.equal(calls.length, 2);
});

test('新浪字段按市场分别拆（港股与贵金属）', async () => {
  const hk = 'var hq_str_hk00700="TENCENT,腾讯控股,346.600,349.400,350.400,344.600,348.000,-1.400,-0.401";\n';
  const pm = 'var hq_str_hf_XAU="3759.77,3758.660,3759.77,3760.12,3784.36,3736.54,16:12:00,3758.66,3760.14,0,0,0,2026-12-09,伦敦金";\n';
  const fetchImpl = async () => ({ ok: true, arrayBuffer: async () => Buffer.from(new TextEncoder().encode(hk + pm)) });
  const service = new QuoteService({ fetchImpl });
  const result = await service.quotes([
    { secid: '116.00700', marketType: 'HK', symbol: '00700' },
    { secid: '122.XAU', marketType: 'PM', symbol: 'XAU' },
  ]);
  const byId = new Map(result.rows.map((row) => [row.quoteId, row]));
  assert.equal(byId.get('116.00700').price, 348);
  assert.equal(byId.get('116.00700').pct, -0.401);
  assert.equal(byId.get('122.XAU').price, 3759.77);
});

test('A 股兜底按 secid 选交易所（000001 指数走 sh，股票走 sz）', async () => {
  const { sinaCode } = await import('../lib/sina.js');
  assert.equal(sinaCode({ marketType: 'CN', symbol: '000001', secid: '1.000001' }), 'sh000001');
  assert.equal(sinaCode({ marketType: 'CN', symbol: '000001', secid: '0.000001' }), 'sz000001');
  assert.equal(sinaCode({ marketType: 'CN', symbol: '600519' }), 'sh600519');
});

test('集合竞价零价尝试新浪补齐，无有效报价时仅界面显示 0.00%', async () => {
  const now = () => Date.parse('2026-12-09T09:15:00+08:00');
  const item = { quoteId: '1.600519', marketType: 'CN', symbol: '600519', name: '贵州茅台' };
  const zeroQuote = { ...QUOTE_PAYLOAD.data.diff[0], f2: 0, f3: -100 };
  const auctionQuote = SINA_TEXT.replace('15:34:58', '09:15:00');
  const zeroSina = auctionQuote.replace(',1523.000,', ',0.000,');

  for (const [sina, expected, price] of [
    [auctionQuote, '+1.40%', 1523],
    [zeroSina, '0.00%', null],
  ]) {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      return url.includes('hq.sinajs.cn')
        ? { ok: true, arrayBuffer: async () => new TextEncoder().encode(sina) }
        : { ok: true, json: async () => ({ data: { diff: [zeroQuote] } }) };
    };
    const api = createApi({
      store: { read: () => ({ watchlist: [item] }) },
      quoteService: new QuoteService({ fetchImpl, now }),
      maxItems: 20,
      now,
    });
    const { rows: [row] } = await api.quotes();
    assert.equal(calls.length, 2);
    assert.equal(row.price, price);
    assert.equal(row.pctText, expected);
    if (price === null) {
      assert.equal(row.pct, null);
      assert.equal(row.direction, 'flat');
    }
  }
});

test('报价 URL 必须请求悬停详情字段（漏了会让卡片全是 —）', async () => {
  const { buildQuoteUrl } = await import('../lib/eastmoney.js');
  const url = buildQuoteUrl(['1.600519', '122.XAU']);
  for (const field of ['f5', 'f6', 'f7', 'f15', 'f16', 'f17', 'f18']) {
    assert.ok(url.includes(`${field}%2C`) || url.includes(`,${field}`) || url.includes(`fields=${field}`), `缺少 ${field}`);
  }
  assert.equal(new URL(url).searchParams.get('fields').split(',').filter((name) => ['f15', 'f16', 'f17', 'f18'].includes(name)).length, 4);
});

test('新浪外盘字段映射：日高/日低/昨收/今开（按东财同分钟值对照过）', async () => {
  const { parseSina } = await import('../lib/sina.js');
  const text = 'var hq_str_hf_XAU="3677.37,3665.670,3677.37,3677.72,3684.54,3652.81,10:24:00,3665.67,3665.15,0,0,0,2026-12-15,伦敦金";';
  const rows = parseSina(text, [{ secid: '122.XAU', marketType: 'PM', symbol: 'XAU' }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].detail.open, 3665.15);
  assert.equal(rows[0].detail.high, 3684.54);
  assert.equal(rows[0].detail.low, 3652.81);
  assert.equal(rows[0].detail.prevClose, 3665.67);
  assert.ok(Math.abs(rows[0].detail.amplitude - 0.87) < 0.05);
});
