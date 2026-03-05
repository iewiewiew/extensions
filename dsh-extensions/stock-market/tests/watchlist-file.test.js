import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { exportDocument, importDocument } from '../lib/transfer.js';
import { fallbackQuoteId } from '../lib/market.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const example = readFileSync(join(root, 'tests', 'fixtures', 'watchlist-example.json'), 'utf8');

test('仓库里的四端示例能整份导入（9 条，无跳过）', () => {
  const parsed = importDocument(example);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.items.length, 9);
  assert.equal(parsed.skipped, 0);

  const bySymbol = new Map(parsed.items.map((item) => [`${item.marketType}:${item.symbol}`, item]));
  for (const key of ['CN:000001', 'PM:XAU', 'HK:01810', 'CN:600487', 'CN:000582', 'CN:513970', 'CN:520600', 'CN:159329', 'CN:513330']) {
    assert.ok(bySymbol.has(key), `缺少 ${key}`);
  }
  // 名称照原样保留，secid 用确定性规则先落一份（指数 000001 会被导入时的名称回查纠正为 1.000001）。
  assert.equal(bySymbol.get('CN:000001').name, '上证指数');
  assert.equal(bySymbol.get('CN:000001').quoteId, '0.000001');
  assert.equal(bySymbol.get('PM:XAU').quoteId, '122.XAU');
});

test('导入的每条都归一成 canonical 字段，且不夹带未知键', () => {
  const parsed = importDocument(example);
  for (const item of parsed.items) {
    assert.deepEqual(Object.keys(item).sort(), ['marketType', 'name', 'quoteId', 'showAmplitude', 'symbol']);
  }
});

test('导入 → 导出 → 再导入是闭环', () => {
  const first = importDocument(example);
  const document = exportDocument(first.items, new Date('2026-12-09T08:00:00Z'));
  assert.equal(document.format, 'stock-market-watchlist');
  assert.equal(document.version, 1);
  assert.equal(document.watchlist.length, 9);
  const second = importDocument(JSON.stringify(document));
  assert.equal(second.items.length, 9);
  assert.deepEqual(
    second.items.map((item) => `${item.marketType}:${item.symbol}`),
    first.items.map((item) => `${item.marketType}:${item.symbol}`),
  );
  for (const item of document.watchlist) {
    assert.deepEqual(Object.keys(item).sort(), ['marketType', 'name', 'quoteId', 'showAmplitude', 'symbol']);
  }
});

test('导出文档能被上游四端的规则接受（旧 code 字段的对照）', () => {
  const first = importDocument(example);
  const document = exportDocument(first.items);
  // Chrome 端会把 canonical 条目读成 code：带上市场前缀才不丢交易所信息。
  const codes = document.watchlist.map((item) => {
    switch (item.marketType) {
      case 'CN': return `${fallbackQuoteId('CN', item.symbol) === null ? '' : item.symbol}`;
      case 'HK': return `hk${item.symbol}`;
      case 'US': return `gb_${item.symbol.toLowerCase()}`;
      default: return `hf_${item.symbol}`;
    }
  });
  assert.equal(codes.length, 9);
  assert.ok(codes.every((code) => code !== ''));
});
