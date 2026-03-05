import test from 'node:test';
import assert from 'node:assert/strict';

import { beijingNow, isMarketOpen } from '../lib/session.js';
import { parseQuotes, parseSuggest, parseTrends, formatPrice, formatPct, direction, formatQuoteTime } from '../lib/quote.js';

/** 摇出一个固定的北京时间「当天分钟 + 月份」。 */
const at = (hour, minute, month = 6) => ({ minutes: hour * 60 + minute, month, clock: 'x' });

test('A 股含 9:15 集合竞价，11:30 与 15:00 收边', () => {
  assert.equal(isMarketOpen('CN', at(9, 14)), false);
  assert.equal(isMarketOpen('CN', at(9, 15)), true);
  assert.equal(isMarketOpen('CN', at(12, 0)), false);
  assert.equal(isMarketOpen('CN', at(13, 0)), true);
  assert.equal(isMarketOpen('CN', at(15, 0)), true);
  assert.equal(isMarketOpen('CN', at(15, 1)), false);
});

test('港股与美股时段', () => {
  assert.equal(isMarketOpen('HK', at(9, 30)), true);
  assert.equal(isMarketOpen('HK', at(12, 1)), false);
  assert.equal(isMarketOpen('HK', at(16, 0)), true);
  assert.equal(isMarketOpen('US', at(21, 30, 6)), true);
  assert.equal(isMarketOpen('US', at(21, 30, 1)), false);
  assert.equal(isMarketOpen('US', at(3, 0, 1)), true);
  assert.equal(isMarketOpen('US', at(4, 30, 6)), false);
  assert.equal(isMarketOpen('PM', at(3, 0)), true);
});

test('beijingNow 固定北京时间，与本机时区无关', () => {
  const clock = beijingNow(new Date('2026-12-09T07:39:00Z'));
  assert.equal(clock.clock, '15:39');
  assert.equal(clock.minutes, 15 * 60 + 39);
  assert.equal(clock.month, 12);
});

test('parseQuotes 兼容停牌字符串与缺字段', () => {
  const rows = parseQuotes({
    data: {
      diff: [
        { f2: 1523, f3: 1.4, f4: 21, f12: '600519', f13: 1, f14: '贵州茅台', f124: 1796802070 },
        { f2: '-', f3: '-', f4: '-', f12: '600000', f13: 1, f14: '浦发银行', f124: 0 },
      ],
    },
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].price, 1523);
  assert.equal(rows[0].quoteId, '1.600519');
  assert.equal(rows[0].pct, 1.4);
  assert.equal(rows[1].price, null);
  assert.equal(rows[1].quoteId, '1.600000');
  assert.deepEqual(parseQuotes({}), []);
});

test('parseTrends 逐行拆时间、价格与量', () => {
  const parsed = parseTrends({
    data: { preClose: 1502, trends: ['2026-12-09 09:30,1510.00,479', '2026-12-09 09:31,1511.00,12', 'bad-line'] },
  });
  assert.equal(parsed.preClose, 1502);
  assert.equal(parsed.points.length, 2);
  assert.deepEqual(parsed.points[0], { at: '2026-12-09 09:30', price: 1510, volume: 479 });
});

test('parseSuggest 只返回对象行', () => {
  const rows = parseSuggest({ QuotationCodeTable: { Data: [{ Code: '600519' }, null, 'x'] } });
  assert.equal(rows.length, 1);
});

test('格式化与方向', () => {
  assert.equal(formatPrice(1523), '1523.00');
  assert.equal(formatPrice(6.6775), '6.678');
  assert.equal(formatPrice(348), '348.00');
  assert.equal(formatPrice(null), '-');
  assert.equal(formatPct(1.4), '+1.40%');
  assert.equal(formatPct(-0.65), '-0.65%');
  assert.equal(formatPct(null), '-');
  assert.equal(direction(1), 'up');
  assert.equal(direction(-1), 'down');
  assert.equal(direction(0), 'flat');
  assert.equal(direction(null), 'none');
  assert.equal(formatQuoteTime(0), '—');
});
