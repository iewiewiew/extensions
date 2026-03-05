/* global StockMarket */
var StockMarket = StockMarket || {};

StockMarket.WATCHLIST_FORMAT = 'stock-market-watchlist';
StockMarket.WATCHLIST_FORMAT_VERSION = 1;

StockMarket.toCanonicalWatchlistItem = function toCanonicalWatchlistItem(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }

  if (item.marketType && item.symbol) {
    return StockMarket.normalizeCanonicalWatchlistItem(item);
  }

  var code = StockMarket.normalizeStockCode(item.code);
  var marketType = StockMarket.getMarketType(code);
  if (!code || !marketType) {
    return null;
  }

  var symbol = code;
  if (marketType === 'CN' || marketType === 'HK') {
    symbol = code.slice(2);
  } else if (marketType === 'US') {
    symbol = code.slice(3).toUpperCase();
  } else if (marketType === 'PM') {
    symbol = code.replace(/^(hf_|gds_)/, '').toUpperCase();
  }

  return StockMarket.normalizeCanonicalWatchlistItem({
    marketType: marketType,
    symbol: symbol,
    name: item.name,
    label: item.label,
    showAmplitude: item.showAmplitude === true || item.showTemperature === true
  });
};

StockMarket.normalizeCanonicalWatchlistItem = function normalizeCanonicalWatchlistItem(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }

  var marketType = typeof item.marketType === 'string' ? item.marketType.trim().toUpperCase() : '';
  if (['CN', 'HK', 'US', 'PM'].indexOf(marketType) === -1) {
    return null;
  }

  var symbol = typeof item.symbol === 'string' ? item.symbol.trim().toUpperCase() : '';
  if (marketType === 'CN') {
    symbol = symbol.replace(/^(SH|SZ)/, '');
    if (!/^\d{6}$/.test(symbol)) {
      return null;
    }
  } else if (marketType === 'HK') {
    symbol = symbol.replace(/^HK/, '');
    if (!/^\d{1,5}$/.test(symbol)) {
      return null;
    }
    symbol = symbol.padStart(5, '0');
  } else {
    symbol = symbol.replace(marketType === 'US' ? /^GB_/ : /^(HF_|GDS_)/, '');
    if (!/^[A-Z0-9.\-]{1,20}$/.test(symbol)) {
      return null;
    }
  }

  var name = typeof item.name === 'string' ? item.name.trim() : '';
  var normalized = {
    marketType: marketType,
    symbol: symbol,
    name: name || symbol,
    showAmplitude: item.showAmplitude === true || item.showTemperature === true
  };
  if (typeof item.label === 'string' && item.label.trim()) {
    normalized.label = item.label.trim();
  }
  return normalized;
};

StockMarket.toInternalWatchlistItem = function toInternalWatchlistItem(item) {
  var normalized = StockMarket.normalizeCanonicalWatchlistItem(item);
  if (!normalized) {
    return null;
  }

  var symbol = normalized.symbol;
  var code;
  if (normalized.marketType === 'CN') {
    code = symbol === '000001' || /^(5|6)/.test(symbol) ? 'sh' + symbol : 'sz' + symbol;
  } else if (normalized.marketType === 'HK') {
    code = 'hk' + symbol;
  } else if (normalized.marketType === 'US') {
    code = 'gb_' + symbol.toLowerCase();
  } else {
    code = symbol === 'AU9999' ? 'gds_au9999' : 'hf_' + symbol.toLowerCase();
  }

  var internal = {
    id: normalized.marketType + '-' + normalized.symbol,
    code: code,
    name: normalized.name,
    showAmplitude: normalized.showAmplitude
  };
  if (normalized.label) {
    internal.label = normalized.label;
  }
  return internal;
};

StockMarket.createWatchlistExport = function createWatchlistExport(watchlist, exportedAt) {
  var canonical = [];
  var seen = {};
  (Array.isArray(watchlist) ? watchlist : []).forEach(function (item) {
    var normalized = StockMarket.toCanonicalWatchlistItem(item);
    if (!normalized) {
      return;
    }
    var key = normalized.marketType + '-' + normalized.symbol;
    if (!seen[key]) {
      seen[key] = true;
      canonical.push(normalized);
    }
  });

  return {
    format: StockMarket.WATCHLIST_FORMAT,
    version: StockMarket.WATCHLIST_FORMAT_VERSION,
    exportedAt: exportedAt || new Date().toISOString(),
    watchlist: canonical
  };
};

StockMarket.parseWatchlistTransfer = function parseWatchlistTransfer(raw) {
  var list = raw;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    if (raw.format && raw.format !== StockMarket.WATCHLIST_FORMAT) {
      throw new Error('不是受支持的自选股文件');
    }
    if (raw.format === StockMarket.WATCHLIST_FORMAT && raw.version !== StockMarket.WATCHLIST_FORMAT_VERSION) {
      throw new Error('暂不支持该文件版本：' + raw.version);
    }
    list = raw.watchlist;
  }
  if (!Array.isArray(list)) {
    throw new Error('JSON 格式无效，需包含 watchlist 数组');
  }

  var normalized = [];
  var seen = {};
  list.forEach(function (item) {
    var canonical = StockMarket.toCanonicalWatchlistItem(item);
    if (!canonical) {
      return;
    }
    var key = canonical.marketType + '-' + canonical.symbol;
    if (seen[key]) {
      return;
    }
    var internal = StockMarket.toInternalWatchlistItem(canonical);
    if (internal) {
      seen[key] = true;
      normalized.push(internal);
    }
  });

  if (!normalized.length) {
    throw new Error('未找到有效的自选股数据');
  }
  return normalized.slice(0, StockMarket.MAX_WATCHLIST);
};
