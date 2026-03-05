/* global StockMarket */
var StockMarket = StockMarket || {};

StockMarket.SINA_SUGGEST_TYPES = '11,22,25,31';
StockMarket.SINA_SUGGEST_URL = 'http://suggest3.sinajs.cn/suggest';
StockMarket.SINA_HQ_URL = 'http://hq.sinajs.cn/list=';

StockMarket.STOCK_DATABASE = [
  { symbol: 'AAPL', name: 'Apple Inc.', marketType: 'US', sinaCode: 'gb_aapl', marketLabel: '美股' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', marketType: 'US', sinaCode: 'gb_msft', marketLabel: '美股' },
  { symbol: '0700', name: '腾讯控股', marketType: 'HK', sinaCode: 'hk00700', marketLabel: '港股' },
  { symbol: '9988', name: '阿里巴巴', marketType: 'HK', sinaCode: 'hk09988', marketLabel: '港股' },
  { symbol: '0941', name: '中国移动', marketType: 'HK', sinaCode: 'hk00941', marketLabel: '港股' },
  { symbol: '600519', name: '贵州茅台', marketType: 'CN', sinaCode: 'sh600519', marketLabel: 'A股' },
  { symbol: '601166', name: '兴业银行', marketType: 'CN', sinaCode: 'sh601166', marketLabel: 'A股' },
  { symbol: '600900', name: '长江电力', marketType: 'CN', sinaCode: 'sh600900', marketLabel: 'A股' },
  { symbol: '000582', name: '北部湾港', marketType: 'CN', sinaCode: 'sz000582', marketLabel: 'A股' },
  { symbol: '515450', name: '红利低波50ETF南方', marketType: 'CN', sinaCode: 'sh515450', marketLabel: 'A股' },
  { symbol: '000001', name: '上证指数', marketType: 'CN', sinaCode: 'sh000001', marketLabel: 'A股' },
  { symbol: 'XAU', name: '国际金价', marketType: 'PM', sinaCode: 'hf_xau', marketLabel: '贵金属' },
  { symbol: 'XAG', name: '国际银价', marketType: 'PM', sinaCode: 'hf_xag', marketLabel: '贵金属' },
  { symbol: 'GC', name: '纽约金价', marketType: 'PM', sinaCode: 'hf_gc', marketLabel: '贵金属' },
  { symbol: 'SI', name: '纽约银价', marketType: 'PM', sinaCode: 'hf_si', marketLabel: '贵金属' }
];

StockMarket.stockSearchKey = function stockSearchKey(item) {
  return item.marketType + '-' + item.sinaCode.toLowerCase();
};

StockMarket.searchLocal = function searchLocal(query) {
  var trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  var normalizedQuery = trimmed.toLowerCase();
  var strippedCode = normalizedQuery.replace(/^(sh|sz|of|hf_)/, '');

  return StockMarket.STOCK_DATABASE.filter(function (stock) {
    return (
      stock.symbol.toLowerCase().indexOf(normalizedQuery) !== -1 ||
      stock.symbol.toLowerCase().indexOf(strippedCode) !== -1 ||
      stock.name.indexOf(trimmed) !== -1 ||
      stock.sinaCode.toLowerCase().indexOf(normalizedQuery) !== -1 ||
      stock.sinaCode.toLowerCase().indexOf(strippedCode) !== -1
    );
  });
};

StockMarket.normalizeSearchQuery = function normalizeSearchQuery(query) {
  var trimmed = query.trim();
  if (!trimmed) {
    return '';
  }

  var prefixed = trimmed.toLowerCase().match(/^(sh|sz)(\d{6})$/);
  if (prefixed) {
    return prefixed[2];
  }

  return trimmed;
};

StockMarket.inferCNSinaCode = function inferCNSinaCode(code) {
  if (code === '000001' || code.indexOf('6') === 0 || code.indexOf('5') === 0) {
    return 'sh' + code;
  }
  return 'sz' + code;
};

StockMarket.toCNSinaCode = function toCNSinaCode(query) {
  var trimmed = query.trim().toLowerCase();
  var prefixed = trimmed.match(/^(sh|sz)(\d{6})$/);
  if (prefixed) {
    return prefixed[1] + prefixed[2];
  }

  if (/^\d{6}$/.test(trimmed)) {
    return StockMarket.inferCNSinaCode(trimmed);
  }

  return null;
};

StockMarket.toPmSinaCode = function toPmSinaCode(query) {
  var trimmed = query.trim().toLowerCase().replace(/\s/g, '');
  if (!trimmed) {
    return null;
  }

  if (StockMarket.PRECIOUS_METAL_ALIASES[trimmed]) {
    return StockMarket.PRECIOUS_METAL_ALIASES[trimmed];
  }

  if (/^hf_[a-z0-9]+$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  if (StockMarket.PRECIOUS_METAL_CODES[trimmed]) {
    return StockMarket.PRECIOUS_METAL_CODES[trimmed];
  }

  return null;
};

StockMarket.normalizeSearchSymbol = function normalizeSearchSymbol(code, marketType) {
  if (marketType === 'HK') {
    return code.replace(/^0+/, '') || code;
  }
  if (marketType === 'US' || marketType === 'PM') {
    return code.toUpperCase();
  }
  return code;
};

StockMarket.parseSinaSuggestResponse = function parseSinaSuggestResponse(responseText) {
  var results = [];
  var seen = {};
  var pattern = /var suggestdata="([^"]*)"/g;
  var match;

  while ((match = pattern.exec(responseText)) !== null) {
    var payload = match[1];
    if (!payload) {
      continue;
    }

    payload.split(';').forEach(function (entry) {
      if (!entry.trim()) {
        return;
      }

      var parts = entry.split(',');
      if (parts.length < 4) {
        return;
      }

      var name = parts[0].trim();
      var typeCode = parts[1];
      var numericCode = parts[2].trim();
      var rawCode = parts[3].trim().toLowerCase();

      if (!name || !numericCode) {
        return;
      }

      var marketType;
      var marketLabel;
      var sinaCode;

      if (typeCode === '31' || rawCode.indexOf('hk') === 0) {
        marketType = 'HK';
        marketLabel = '港股';
        sinaCode = rawCode.indexOf('hk') === 0 ? rawCode : 'hk' + numericCode.padStart(5, '0');
      } else if (rawCode.indexOf('gb_') === 0 || rawCode.indexOf('us') === 0) {
        marketType = 'US';
        marketLabel = '美股';
        sinaCode = rawCode;
      } else {
        marketType = 'CN';
        marketLabel = 'A股';
        if (rawCode.indexOf('of') === 0) {
          sinaCode = StockMarket.inferCNSinaCode(numericCode);
        } else if (/^(sh|sz)/.test(rawCode)) {
          sinaCode = rawCode;
        } else {
          sinaCode = StockMarket.inferCNSinaCode(numericCode);
        }
      }

      var dedupeKey = marketType + '-' + sinaCode;
      if (seen[dedupeKey]) {
        return;
      }
      seen[dedupeKey] = true;

      results.push({
        symbol: StockMarket.normalizeSearchSymbol(numericCode, marketType),
        name: name,
        marketType: marketType,
        sinaCode: sinaCode,
        marketLabel: marketLabel
      });
    });
  }

  return results;
};

StockMarket.sortSearchResults = function sortSearchResults(results, query) {
  var normalizedQuery = query.trim().toLowerCase();

  return results.slice().sort(function (a, b) {
    var score = function (item) {
      var code = item.sinaCode.toLowerCase();
      var symbol = item.symbol.toLowerCase();
      var name = item.name;

      if (code === normalizedQuery || symbol === normalizedQuery) {
        return 0;
      }
      if (name === query.trim()) {
        return 1;
      }
      if (code.indexOf(normalizedQuery) === 0 || symbol.indexOf(normalizedQuery) === 0) {
        return 2;
      }
      if (name.indexOf(query.trim()) === 0) {
        return 3;
      }
      if (symbol.indexOf(normalizedQuery) !== -1 || code.indexOf(normalizedQuery) !== -1) {
        return 4;
      }
      if (name.indexOf(query.trim()) !== -1) {
        return 5;
      }
      return 6;
    };

    var diff = score(a) - score(b);
    if (diff !== 0) {
      return diff;
    }
    return a.sinaCode.localeCompare(b.sinaCode);
  });
};

StockMarket.resolveDirectCode = async function resolveDirectCode(query, fetchText) {
  var sinaCode = StockMarket.toCNSinaCode(query);
  if (!sinaCode || !fetchText) {
    return null;
  }

  var numericCode = sinaCode.replace(/^(sh|sz)/i, '');

  try {
    var text = await fetchText(StockMarket.SINA_HQ_URL + sinaCode);
    var match = text.match(/="([^"]+)"/);
    if (!match || !match[1] || !match[1].trim()) {
      return null;
    }

    var name = match[1].split(',')[0].trim();
    if (!name) {
      return null;
    }

    return {
      symbol: numericCode,
      name: name,
      marketType: 'CN',
      sinaCode: sinaCode,
      marketLabel: 'A股'
    };
  } catch (error) {
    return null;
  }
};

StockMarket.resolvePmSearchCode = async function resolvePmSearchCode(query, fetchText) {
  var sinaCode = StockMarket.toPmSinaCode(query);
  if (!sinaCode || !fetchText) {
    return null;
  }

  var symbol = sinaCode.replace(/^hf_/, '').toUpperCase();

  try {
    var text = await fetchText(StockMarket.SINA_HQ_URL + StockMarket.toSinaRequestCode(sinaCode));
    var match = text.match(/="([^"]+)"/);
    if (!match || !match[1] || !match[1].trim()) {
      return null;
    }

    var displayName = StockMarket.PM_CNY_NAMES[sinaCode.toLowerCase()]
      || symbol;

    return {
      symbol: symbol,
      name: displayName,
      marketType: 'PM',
      sinaCode: sinaCode.toLowerCase(),
      marketLabel: '贵金属'
    };
  } catch (error) {
    return null;
  }
};

StockMarket.searchAll = async function searchAll(query, fetchText) {
  var trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  var merged = {};
  StockMarket.searchLocal(trimmed).forEach(function (item) {
    merged[StockMarket.stockSearchKey(item)] = item;
  });

  if (fetchText) {
    var normalizedQuery = StockMarket.normalizeSearchQuery(trimmed);
    if (normalizedQuery) {
      try {
        var suggestUrl =
          StockMarket.SINA_SUGGEST_URL +
          '/type=' +
          StockMarket.SINA_SUGGEST_TYPES +
          '&key=' +
          encodeURIComponent(normalizedQuery) +
          '&name=suggestdata';
        var suggestText = await fetchText(suggestUrl);
        StockMarket.parseSinaSuggestResponse(suggestText).forEach(function (item) {
          merged[StockMarket.stockSearchKey(item)] = item;
        });
      } catch (error) {
        // keep local results
      }
    }

    if (StockMarket.toCNSinaCode(trimmed)) {
      var cnDirect = await StockMarket.resolveDirectCode(trimmed, fetchText);
      if (cnDirect) {
        merged[StockMarket.stockSearchKey(cnDirect)] = cnDirect;
      }
    }

    if (StockMarket.toPmSinaCode(trimmed)) {
      var pmDirect = await StockMarket.resolvePmSearchCode(trimmed, fetchText);
      if (pmDirect) {
        merged[StockMarket.stockSearchKey(pmDirect)] = pmDirect;
      }
    }
  }

  return StockMarket.sortSearchResults(Object.keys(merged).map(function (key) {
    return merged[key];
  }), trimmed);
};

StockMarket.searchResultToWatchCode = function searchResultToWatchCode(item) {
  return StockMarket.normalizeStockCode(item.sinaCode) || item.sinaCode.toLowerCase();
};

StockMarket.formatSearchResultLabel = function formatSearchResultLabel(item) {
  var code = item.sinaCode.toLowerCase();
  return code + ' | ' + item.name + ' ' + item.marketLabel;
};
