/**
 * 交易时段判断（纯函数，固定 Asia/Shanghai，不依赖本机时区）。
 *
 * 规则与 OpenIDEA 端 `src/session.rs` 一致：A 股含 9:15 集合竞价，美股按 3–10 月近似夏令时，
 * 贵金属近 24 小时。这里只回答「要不要自动刷新」，不回答「能不能查」。
 * @module dsh-stock-market/session
 */

/** 一天分钟数。 */
const DAY_MINUTES = 24 * 60;

/** 北京时间格式化器（只取时分与月份）。 */
const BEIJING = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Shanghai',
  hour12: false,
  month: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
});

/**
 * 当前北京时间。
 * @param {Date} [now] 用于测试的时钟。
 * @returns {{ minutes: number, month: number, clock: string }} 当天分钟数、月份与 `HH:MM`。
 */
export function beijingNow(now = new Date()) {
  const parts = BEIJING.formatToParts(now);
  const pick = (type) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const hour = pick('hour') % 24;
  const minute = pick('minute');
  return {
    minutes: hour * 60 + minute,
    month: pick('month'),
    clock: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

/**
 * 某市场此刻是否处于交易时段。
 * @param {string} marketType CN/HK/US/PM。
 * @param {{ minutes: number, month: number }} [clock] 北京时间，默认取当前。
 * @returns {boolean} 是否交易中。
 */
export function isMarketOpen(marketType, clock = beijingNow()) {
  const minutes = clock.minutes % DAY_MINUTES;
  switch (marketType) {
    case 'CN':
      return (minutes >= 9 * 60 + 15 && minutes <= 11 * 60 + 30)
        || (minutes >= 13 * 60 && minutes <= 15 * 60);
    case 'HK':
      return (minutes >= 9 * 60 + 30 && minutes <= 12 * 60)
        || (minutes >= 13 * 60 && minutes <= 16 * 60);
    case 'US': {
      const summer = clock.month >= 3 && clock.month <= 10;
      const [start, end] = summer ? [21 * 60 + 30, 4 * 60] : [22 * 60 + 30, 5 * 60];
      return minutes >= start || minutes < end;
    }
    case 'PM':
      return true;
    default:
      return false;
    }
}
