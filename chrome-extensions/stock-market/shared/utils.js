/* global StockMarket */
var StockMarket = StockMarket || {};

StockMarket.MAX_WATCHLIST = 20;

/** Internal normalized hf_ codes (lowercase suffix). */
StockMarket.PRECIOUS_METAL_CODES = {
  xau: 'hf_xau',
  xag: 'hf_xag',
  gc: 'hf_gc',
  si: 'hf_si',
  au9999: 'gds_au9999'
};

StockMarket.PRECIOUS_METAL_ALIASES = {
  黄金: 'hf_xau',
  白银: 'hf_xag',
  国际金价: 'hf_xau',
  国际银价: 'hf_xag',
  伦敦金: 'hf_xau',
  伦敦银: 'hf_xag',
  现货黄金: 'hf_xau',
  现货白银: 'hf_xag',
  纽约黄金: 'hf_gc',
  纽约白银: 'hf_si',
  gold: 'hf_xau',
  silver: 'hf_xag',
  沪金99: 'gds_au9999',
  au9999: 'gds_au9999'
};

/** 1 金衡盎司 = 31.1034768 克 */
StockMarket.TROY_OZ_TO_GRAM = 31.1034768;

StockMarket.PM_CNY_NAMES = {
  hf_xau: '国际金价',
  hf_xag: '国际银价',
  hf_gc: '纽约金价',
  hf_si: '纽约银价',
  gds_au9999: '沪金99'
};

StockMarket.needsFxRate = function needsFxRate(codes) {
  return codes.some(function (code) {
    return code && code.startsWith('hf_');
  });
};

StockMarket.parseUsdcnyRate = function parseUsdcnyRate(parts) {
  if (!parts || parts.length < 4) {
    return NaN;
  }
  var current = parseFloat(parts[3]);
  if (!isNaN(current) && current > 0) {
    return current;
  }
  var bid = parseFloat(parts[1]);
  var ask = parseFloat(parts[2]);
  if (!isNaN(bid) && !isNaN(ask) && bid > 0 && ask > 0) {
    return (bid + ask) / 2;
  }
  return NaN;
};

StockMarket.getPmPriceDigits = function getPmPriceDigits(code) {
  return code === 'hf_xag' || code === 'hf_si' ? 2 : 3;
};

StockMarket.formatPmPrice = function formatPmPrice(value, code) {
  var num = parseFloat(value);
  if (isNaN(num)) {
    return '--';
  }
  return num.toFixed(StockMarket.getPmPriceDigits(code));
};

StockMarket.convertPmQuoteToCny = function convertPmQuoteToCny(quote, code, usdCnyRate) {
  if (!quote || isNaN(usdCnyRate) || usdCnyRate <= 0) {
    return quote;
  }

  var digits = StockMarket.getPmPriceDigits(code);
  var factor = usdCnyRate / StockMarket.TROY_OZ_TO_GRAM;
  var convert = function (value) {
    return parseFloat((value * factor).toFixed(digits));
  };

  quote.price = convert(quote.price);
  quote.open = convert(quote.open);
  quote.high = convert(quote.high);
  quote.low = convert(quote.low);
  quote.previousClose = convert(quote.previousClose);
  quote.change = parseFloat((quote.price - quote.previousClose).toFixed(digits));
  quote.changePercent = quote.previousClose > 0
    ? parseFloat(((quote.change / quote.previousClose) * 100).toFixed(2))
    : 0;
  quote.unit = '元/克';
  quote.name = StockMarket.PM_CNY_NAMES[code] || quote.name;
  return quote;
};

StockMarket.applyPmCnyConversion = function applyPmCnyConversion(results, usdCnyRate) {
  if (!results || isNaN(usdCnyRate) || usdCnyRate <= 0) {
    return results;
  }

  Object.keys(results).forEach(function (code) {
    if (code.startsWith('hf_')) {
      StockMarket.convertPmQuoteToCny(results[code], code, usdCnyRate);
    }
  });
  return results;
};

/** Sina API requires uppercase metal suffix: hf_XAU not hf_xau. */
StockMarket.toSinaRequestCode = function toSinaRequestCode(code) {
  if (!code) {
    return code;
  }
  if (code.startsWith('hf_')) {
    return 'hf_' + code.slice(3).toUpperCase();
  }
  if (code.startsWith('gds_')) {
    return 'gds_' + code.slice(4).toUpperCase();
  }
  return code;
};

StockMarket.isPreciousMetalCode = function isPreciousMetalCode(code) {
  var normalized = StockMarket.normalizeStockCode(code);
  return !!(normalized && (normalized.startsWith('hf_') || normalized.startsWith('gds_')));
};

/**
 * Normalize user input to Sina code (e.g. sh600519, hk01810, hf_xau).
 */
StockMarket.getMarketType = function getMarketType(code) {
  var normalized = StockMarket.normalizeStockCode(code);
  if (!normalized) {
    return null;
  }
  if (normalized.startsWith('hf_') || normalized.startsWith('gds_')) {
    return 'PM';
  }
  if (normalized.startsWith('gb_')) {
    return 'US';
  }
  if (normalized.startsWith('hk')) {
    return 'HK';
  }
  if (normalized.startsWith('sh') || normalized.startsWith('sz')) {
    return 'CN';
  }
  return null;
};

StockMarket.normalizeStockCode = function normalizeStockCode(input) {
  if (!input || typeof input !== 'string') {
    return null;
  }

  var raw = input.trim().toLowerCase().replace(/\s/g, '');
  if (!raw) {
    return null;
  }

  if (StockMarket.PRECIOUS_METAL_ALIASES[raw]) {
    return StockMarket.PRECIOUS_METAL_ALIASES[raw];
  }

  if (/^(hf_|gds_|gb_)[a-z0-9.\-]+$/i.test(raw)) {
    return raw;
  }

  if (StockMarket.PRECIOUS_METAL_CODES[raw]) {
    return StockMarket.PRECIOUS_METAL_CODES[raw];
  }

  var prefix = '';
  var digits = raw;

  if (/^(sh|sz|hk)/.test(raw)) {
    prefix = raw.slice(0, 2);
    digits = raw.slice(2);
  }

  digits = digits.replace(/\D/g, '');
  if (!digits) {
    return null;
  }

  if (prefix === 'hk') {
    if (digits.length > 5) {
      return null;
    }
    return prefix + digits.padStart(5, '0');
  }

  if (!prefix) {
    if (digits.length === 6 && /^6/.test(digits)) {
      prefix = 'sh';
    } else if (digits.length === 6 && /^[013]/.test(digits)) {
      prefix = 'sz';
    } else if (digits.length >= 1 && digits.length <= 5) {
      prefix = 'hk';
      digits = digits.padStart(5, '0');
    } else {
      return null;
    }
  }

  return prefix + digits;
};

StockMarket.isCNTradingHours = function isCNTradingHours(date) {
  var now = date || new Date();
  var parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false
  }).formatToParts(now);

  var weekday = '';
  var hour = 0;
  var minute = 0;

  parts.forEach(function (part) {
    if (part.type === 'weekday') weekday = part.value;
    if (part.type === 'hour') hour = parseInt(part.value, 10);
    if (part.type === 'minute') minute = parseInt(part.value, 10);
  });

  if (weekday === 'Sat' || weekday === 'Sun') {
    return false;
  }

  var totalMinutes = hour * 60 + minute;
  return totalMinutes >= 9 * 60 + 15 && totalMinutes < 15 * 60;
};

StockMarket.isHKTradingHours = function isHKTradingHours(date) {
  var now = date || new Date();
  var parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Hong_Kong',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false
  }).formatToParts(now);

  var weekday = '';
  var hour = 0;
  var minute = 0;

  parts.forEach(function (part) {
    if (part.type === 'weekday') weekday = part.value;
    if (part.type === 'hour') hour = parseInt(part.value, 10);
    if (part.type === 'minute') minute = parseInt(part.value, 10);
  });

  if (weekday === 'Sat' || weekday === 'Sun') {
    return false;
  }

  var totalMinutes = hour * 60 + minute;
  return (
    (totalMinutes >= 9 * 60 + 30 && totalMinutes < 12 * 60) ||
    (totalMinutes >= 13 * 60 && totalMinutes < 16 * 60)
  );
};

/**
 * Trading hours: A 股或港股任一侧处于交易时段即刷新。
 */
StockMarket.isTradingHours = function isTradingHours(date) {
  return StockMarket.isCNTradingHours(date) || StockMarket.isHKTradingHours(date);
};

/** 贵金属近 24h 报价，自选股含 hf_ 代码时收盘也继续刷新。 */
StockMarket.shouldAutoRefresh = function shouldAutoRefresh(watchlist) {
  if (!watchlist || !watchlist.length) {
    return false;
  }
  if (watchlist.some(function (item) {
    return StockMarket.isPreciousMetalCode(item.code);
  })) {
    return true;
  }
  return StockMarket.isTradingHours();
};

StockMarket.PRICE_DECIMALS = 3;

StockMarket.formatPrice = function formatPrice(value) {
  var num = parseFloat(value);
  if (isNaN(num)) {
    return '--';
  }
  return num.toFixed(StockMarket.PRICE_DECIMALS);
};

StockMarket.formatChangeAmount = function formatChangeAmount(value) {
  var num = parseFloat(value);
  if (isNaN(num)) {
    return '--';
  }
  var formatted = num.toFixed(StockMarket.PRICE_DECIMALS);
  return num > 0 ? '+' + formatted : formatted;
};

StockMarket.calcChange = function calcChange(current, previousClose) {
  var price = parseFloat(current);
  var prev = parseFloat(previousClose);
  if (isNaN(price) || isNaN(prev) || prev === 0) {
    return { change: 0, changePercent: 0 };
  }
  var change = price - prev;
  var changePercent = (change / prev) * 100;
  return {
    change: change,
    changePercent: changePercent
  };
};

StockMarket.getChangeClass = function getChangeClass(changePercent) {
  var num = parseFloat(changePercent);
  if (isNaN(num) || num === 0) {
    return 'flat';
  }
  return num > 0 ? 'up' : 'down';
};

StockMarket.getSinaFinanceUrl = function getSinaFinanceUrl(code) {
  var normalized = StockMarket.normalizeStockCode(code);
  if (!normalized) {
    return 'https://finance.sina.com.cn/';
  }
  if (normalized.startsWith('hf_')) {
    return 'https://finance.sina.com.cn/money/forex/hq/' + normalized.toUpperCase() + '.shtml';
  }
  if (normalized.startsWith('gds_')) {
    return 'https://finance.sina.com.cn/money/future/hf.html';
  }
  if (normalized.startsWith('gb_')) {
    return 'https://stock.finance.sina.com.cn/usstock/quotes/' + normalized.slice(3).toUpperCase() + '.html';
  }
  if (normalized.startsWith('hk')) {
    return (
      'https://stock.finance.sina.com.cn/hkstock/quotes/' + normalized.slice(2) + '.html'
    );
  }
  var market = normalized.startsWith('sh') ? 'sh' : 'sz';
  var digits = normalized.slice(2);
  return 'https://finance.sina.com.cn/realstock/company/' + market + digits + '/nc.shtml';
};

StockMarket.parseHfQuote = function parseHfQuote(code, parts) {
  if (!parts || parts.length < 6) {
    return null;
  }

  var price = parseFloat(parts[0]);
  var previousClose = parseFloat(parts[1]);
  var open = parseFloat(parts[2]);
  var high = parseFloat(parts[4]);
  var low = parseFloat(parts[5]);
  var time = '';
  var date = '';
  var name = '';

  for (var i = 0; i < parts.length; i += 1) {
    if (/^\d{2}:\d{2}:\d{2}$/.test(parts[i])) {
      time = parts[i];
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(parts[i])) {
      date = parts[i];
    }
  }

  for (var j = parts.length - 1; j >= 0; j -= 1) {
    var segment = (parts[j] || '').trim();
    if (!segment || segment === '0' || /^-?\d+(\.\d+)?$/.test(segment)) {
      continue;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(segment) || /^\d{2}:\d{2}:\d{2}$/.test(segment)) {
      continue;
    }
    name = segment;
    break;
  }

  if (!name) {
    name = code.toUpperCase();
  }

  if (isNaN(price) || price === 0) {
    return null;
  }

  if (isNaN(open)) {
    open = price;
  }
  if (isNaN(previousClose)) {
    previousClose = price;
  }
  if (isNaN(high)) {
    high = price;
  }
  if (isNaN(low)) {
    low = price;
  }

  var changeInfo = StockMarket.calcChange(price, previousClose);

  return {
    code: code,
    name: name,
    price: price,
    open: open,
    previousClose: previousClose,
    high: high,
    low: low,
    change: changeInfo.change,
    changePercent: changeInfo.changePercent,
    date: date,
    time: time,
    unit: 'USD/oz',
    rawUnit: 'USD/oz'
  };
};

StockMarket.parseGdsQuote = function parseGdsQuote(code, parts) {
  if (!parts || parts.length < 14) {
    return null;
  }
  var price = parseFloat(parts[0]);
  if (isNaN(price) || price <= 0) {
    return null;
  }
  var previousClose = parseFloat(parts[7]);
  previousClose = !isNaN(previousClose) && previousClose > 0 ? previousClose : price;
  var open = parseFloat(parts[2]);
  var high = parseFloat(parts[4]);
  var low = parseFloat(parts[5]);
  var changeInfo = StockMarket.calcChange(price, previousClose);
  return {
    code: code,
    name: (parts[13] || StockMarket.PM_CNY_NAMES[code] || code).trim(),
    price: price,
    open: !isNaN(open) && open > 0 ? open : price,
    previousClose: previousClose,
    high: !isNaN(high) && high > 0 ? high : price,
    low: !isNaN(low) && low > 0 ? low : price,
    change: changeInfo.change,
    changePercent: changeInfo.changePercent,
    date: parts[12] || '',
    time: parts[6] || '',
    unit: '元/克'
  };
};

StockMarket.parseGbQuote = function parseGbQuote(code, parts) {
  if (!parts || parts.length < 11) {
    return null;
  }
  var price = parseFloat(parts[1]);
  if (isNaN(price) || price <= 0) {
    return null;
  }
  var previousClose = parseFloat(parts[8]);
  previousClose = !isNaN(previousClose) && previousClose > 0 ? previousClose : price;
  var changeInfo = StockMarket.calcChange(price, previousClose);
  var reportedPercent = parseFloat(parts[2]);
  return {
    code: code,
    name: (parts[0] || code.slice(3).toUpperCase()).trim(),
    price: price,
    open: parseFloat(parts[26]) || price,
    previousClose: previousClose,
    high: parseFloat(parts[5]) || price,
    low: parseFloat(parts[6]) || price,
    change: changeInfo.change,
    changePercent: isNaN(reportedPercent) ? changeInfo.changePercent : reportedPercent,
    date: '',
    time: ''
  };
};

StockMarket.parseSinaQuote = function parseSinaQuote(code, parts) {
  var market = StockMarket.getMarketType(code);
  var name = '';
  var open = NaN;
  var previousClose = NaN;
  var price = NaN;
  var high = NaN;
  var low = NaN;
  var change = NaN;
  var changePercent = NaN;
  var date = '';
  var time = '';

  if (code.startsWith('gds_')) {
    return StockMarket.parseGdsQuote(code, parts);
  }
  if (market === 'PM') {
    return StockMarket.parseHfQuote(code, parts);
  }
  if (market === 'US') {
    return StockMarket.parseGbQuote(code, parts);
  }

  if (market === 'HK') {
    if (parts.length < 9) {
      return null;
    }
    name = (parts[1] || parts[0] || '').trim();
    open = parseFloat(parts[2]);
    previousClose = parseFloat(parts[3]);
    high = parseFloat(parts[4]);
    low = parseFloat(parts[5]);
    price = parseFloat(parts[6]);
    change = parseFloat(parts[7]);
    changePercent = parseFloat(parts[8]);
    date = parts[parts.length - 2] || '';
    time = parts[parts.length - 1] || '';
  } else {
    if (parts.length < 6) {
      return null;
    }
    name = parts[0].trim();
    open = parseFloat(parts[1]);
    previousClose = parseFloat(parts[2]);
    price = parseFloat(parts[3]);
    high = parseFloat(parts[4]);
    low = parseFloat(parts[5]);
    var end = parts.length - 1;
    if (parts[end] === '') {
      end -= 1;
    }
    date = end >= 1 ? parts[end - 1] : '';
    time = end >= 0 ? parts[end] : '';
  }

  if (!name || isNaN(price) || price === 0) {
    return null;
  }

  if (isNaN(change) || isNaN(changePercent)) {
    var changeInfo = StockMarket.calcChange(price, previousClose);
    change = changeInfo.change;
    changePercent = changeInfo.changePercent;
  }

  return {
    code: code,
    name: name,
    price: price,
    open: isNaN(open) ? price : open,
    previousClose: isNaN(previousClose) ? price : previousClose,
    high: isNaN(high) ? price : high,
    low: isNaN(low) ? price : low,
    change: change,
    changePercent: changePercent,
    date: date,
    time: time
  };
};

StockMarket.parseSinaResponse = function parseSinaResponse(text) {
  var results = {};
  if (!text) {
    return results;
  }

  var regex = /var\s+hq_str_(\w+)\s*=\s*"([^"]*)"/g;
  var match;
  var usdCnyRate = NaN;

  while ((match = regex.exec(text)) !== null) {
    var code = match[1].toLowerCase();
    var dataString = match[2];
    if (!dataString) {
      continue;
    }

    var parts = dataString.split(',');

    if (code === 'usdcny' || code === 'fx_susdcny') {
      var rate = StockMarket.parseUsdcnyRate(parts);
      if (!isNaN(rate) && rate > 0) {
        usdCnyRate = rate;
      }
      continue;
    }

    var quote = StockMarket.parseSinaQuote(code, parts);
    if (!quote) {
      continue;
    }

    results[code] = quote;
  }

  StockMarket.applyPmCnyConversion(results, usdCnyRate);
  return results;
};

/**
 * Parse quotes in popup context (always uses latest utils.js, not cached SW).
 */
StockMarket.parseQuotesResponse = function parseQuotesResponse(response) {
  if (response && response.raw) {
    return StockMarket.parseSinaResponse(response.raw);
  }
  return (response && response.data) || {};
};

StockMarket.sanitizeCachedQuotes = function sanitizeCachedQuotes(quotes) {
  if (!quotes || typeof quotes !== 'object') {
    return {};
  }

  var cleaned = Object.assign({}, quotes);
  Object.keys(cleaned).forEach(function (code) {
    var quote = cleaned[code];
    if (code.startsWith('hf_') && quote && quote.unit === 'USD/oz') {
      delete cleaned[code];
    }
  });
  return cleaned;
};
