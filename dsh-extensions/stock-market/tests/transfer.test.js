import test from 'node:test';
import assert from 'node:assert/strict';

import { exportDocument, importDocument, WATCHLIST_FORMAT } from '../lib/transfer.js';

test('导出 v1 文档只带 canonical 字段', () => {
  const document = exportDocument([{ marketType: 'CN', symbol: '600519', name: '贵州茅台', showAmplitude: false, quoteId: '1.600519' }]);
  assert.equal(document.format, WATCHLIST_FORMAT);
  assert.equal(document.version, 1);
  assert.deepEqual(document.watchlist[0], {
    marketType: 'CN', symbol: '600519', name: '贵州茅台', showAmplitude: false, quoteId: '1.600519',
  });
});

test('导入仓内分享的四端示例文件', () => {
  const example = {
    format: 'stock-market-watchlist', version: 1,
    watchlist: [
      { marketType: 'CN', symbol: '000001', name: '上证指数', showAmplitude: false },
      { marketType: 'PM', symbol: 'XAU', name: '国际金价', showAmplitude: false },
      { marketType: 'HK', symbol: '01810', name: '小米集团', showAmplitude: false },
      { marketType: 'CN', symbol: '000582', name: '北部湾港', showAmplitude: false },
    ],
  };
  const parsed = importDocument(example);
  assert.equal(parsed.items.length, 4);
  assert.equal(parsed.skipped, 0);
  // 纯格式层只按代码给确定性 secid；指数回查在 api 层（见 service-api.test.js）。
  assert.equal(parsed.items[0].quoteId, '0.000001');
  assert.equal(parsed.items[1].quoteId, '122.XAU');
  assert.equal(parsed.items[2].quoteId, '116.01810');
});

test('裸数组与旧版 code 条目也能导入', () => {
  const parsed = importDocument([{ code: 'sh600519', name: '贵州茅台' }, { code: 'gb_aapl', name: '苹果' }]);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].marketType, 'CN');
  assert.equal(parsed.items[1].marketType, 'US');
});

test('坏输入报错而不是静默成功', () => {
  assert.equal(importDocument('{').error, 'invalid-json');
  assert.equal(importDocument({ format: 'other' }).error, 'unknown-format');
  assert.equal(importDocument({ format: 'stock-market-watchlist', version: 9 }).error, 'newer-version');
  assert.equal(importDocument({}).error, 'missing-watchlist');
  const mixed = importDocument({ watchlist: [{ marketType: 'CN', symbol: '600519' }, { nope: true }] });
  assert.equal(mixed.items.length, 1);
  assert.equal(mixed.skipped, 1);
});

test('导入截断到 20 条', () => {
  const rows = Array.from({ length: 26 }, (_, index) => ({ marketType: 'CN', symbol: String(600000 + index) }));
  const parsed = importDocument({ watchlist: rows });
  assert.equal(parsed.items.length, 20);
  assert.equal(parsed.skipped, 6);
});
