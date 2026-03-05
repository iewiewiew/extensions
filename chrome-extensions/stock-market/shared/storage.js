/* global StockMarket */
var StockMarket = StockMarket || {};

StockMarket.storageGet = function storageGet(keys) {
  return new Promise(function (resolve) {
    chrome.storage.sync.get(keys, function (result) {
      resolve(result);
    });
  });
};

StockMarket.storageSet = function storageSet(data) {
  return new Promise(function (resolve) {
    chrome.storage.sync.set(data, function () {
      resolve();
    });
  });
};

StockMarket.getWatchlist = async function getWatchlist() {
  var result = await StockMarket.storageGet({ watchlist: [] });
  return Array.isArray(result.watchlist) ? result.watchlist : [];
};

StockMarket.setWatchlist = async function setWatchlist(watchlist) {
  await StockMarket.storageSet({ watchlist: watchlist });
};

StockMarket.getCachedQuotes = async function getCachedQuotes() {
  var result = await StockMarket.storageGet({ cachedQuotes: {} });
  return result.cachedQuotes || {};
};

StockMarket.setCachedQuotes = async function setCachedQuotes(quotes) {
  await StockMarket.storageSet({ cachedQuotes: quotes });
};
