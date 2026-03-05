import test from 'node:test';
import assert from 'node:assert/strict';

import { fallbackQuoteId, guessSymbol, itemFromSuggest, normalizeItem, normalizeSymbol, marketFromQuoteId } from '../lib/market.js';

test('guessSymbol 认代码、前缀与字母代码', () => {
  assert.deepEqual(guessSymbol('600519'), { marketType: 'CN', symbol: '600519' });
  assert.deepEqual(guessSymbol('sh600519'), { marketType: 'CN', symbol: '600519' });
  assert.deepEqual(guessSymbol('sz000001'), { marketType: 'CN', symbol: '000001' });
  assert.deepEqual(guessSymbol('hk00700'), { marketType: 'HK', symbol: '00700' });
  assert.deepEqual(guessSymbol('00700'), { marketType: 'HK', symbol: '00700' });
  assert.deepEqual(guessSymbol('gb_aapl'), { marketType: 'US', symbol: 'AAPL' });
  assert.deepEqual(guessSymbol('hf_xau'), { marketType: 'PM', symbol: 'XAU' });
  assert.deepEqual(guessSymbol('XAU'), { marketType: 'PM', symbol: 'XAU' });
  assert.deepEqual(guessSymbol('AAPL'), { marketType: 'US', symbol: 'AAPL' });
  assert.equal(guessSymbol('腾讯'), null);
  assert.equal(guessSymbol(''), null);
});

test('fallbackQuoteId 按市场给确定性 secid', () => {
  assert.equal(fallbackQuoteId('CN', '600519'), '1.600519');
  assert.equal(fallbackQuoteId('CN', '000001'), '0.000001');
  assert.equal(fallbackQuoteId('CN', '513970'), '1.513970');
  assert.equal(fallbackQuoteId('HK', '00700'), '116.00700');
  assert.equal(fallbackQuoteId('PM', 'XAU'), '122.XAU');
  assert.equal(fallbackQuoteId('CN', 'abc'), null);
});

test('normalizeItem 兼容 canonical 与 Chrome 旧版 code', () => {
  assert.deepEqual(normalizeItem({ marketType: 'CN', symbol: 'sh600519', name: '贵州茅台' }), {
    marketType: 'CN', symbol: '600519', name: '贵州茅台', showAmplitude: false, quoteId: '1.600519',
  });
  assert.deepEqual(normalizeItem({ code: 'hk01810', name: '小米集团' }), {
    marketType: 'HK', symbol: '01810', name: '小米集团', showAmplitude: false, quoteId: '116.01810',
  });
  assert.equal(normalizeItem({ marketType: 'CN', symbol: '123' }), null);
  assert.equal(normalizeItem(null), null);
  assert.equal(normalizeItem({ marketType: 'XX', symbol: '1' }), null);
});

test('itemFromSuggest 用 QuoteID 定市场与 secid', () => {
  const item = itemFromSuggest({ Code: '00700', Name: '腾讯控股', QuoteID: '116.00700', Classify: 'HK' });
  assert.equal(item.marketType, 'HK');
  assert.equal(item.quoteId, '116.00700');
  assert.equal(item.name, '腾讯控股');

  const pm = itemFromSuggest({ Code: 'XAU', Name: '黄金/美元', QuoteID: '122.XAU', Classify: 'FORPM' });
  assert.equal(pm.marketType, 'PM');
  assert.equal(pm.symbol, 'XAU');
  assert.equal(pm.quoteId, '122.XAU');

  assert.equal(itemFromSuggest({ Code: 'BK0475', Name: '银行', QuoteID: '90.BK0475', Classify: 'BK' }), null);
});

test('marketFromQuoteId 覆盖四市场', () => {
  assert.equal(marketFromQuoteId('1.600519'), 'CN');
  assert.equal(marketFromQuoteId('0.000001'), 'CN');
  assert.equal(marketFromQuoteId('116.00700'), 'HK');
  assert.equal(marketFromQuoteId('105.AAPL'), 'US');
  assert.equal(marketFromQuoteId('106.BABA'), 'US');
  assert.equal(marketFromQuoteId('122.XAU'), 'PM');
  assert.equal(marketFromQuoteId('90.BK0475'), null);
});

test('normalizeSymbol 逐市场校验', () => {
  assert.equal(normalizeSymbol('HK', '700'), '00700');
  assert.equal(normalizeSymbol('US', 'gb_aapl'), 'AAPL');
  assert.equal(normalizeSymbol('PM', 'hf_xau'), 'XAU');
  assert.equal(normalizeSymbol('CN', 'sz000001'), '000001');
  assert.equal(normalizeSymbol('US', '中文'), null);
});
