/* global StockMarket */
var StockMarket = StockMarket || {};

StockMarket.searchStocks = function searchStocks(query) {
  return new Promise(function (resolve, reject) {
    var trimmed = (query || '').trim();
    if (!trimmed) {
      resolve([]);
      return;
    }

    var localResults = StockMarket.searchLocal(trimmed);

    chrome.runtime.sendMessage(
      { type: 'SEARCH_STOCKS', query: trimmed },
      function (response) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response || !response.ok) {
          reject(new Error((response && response.error) || '搜索失败'));
          return;
        }
        resolve(response.results || localResults);
      }
    );
  });
};

StockMarket.fetchQuotes = function fetchQuotes(codes) {
  return new Promise(function (resolve, reject) {
    if (!codes || codes.length === 0) {
      resolve({});
      return;
    }

    chrome.runtime.sendMessage(
      { type: 'FETCH_QUOTES', codes: codes },
      function (response) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response || !response.ok) {
          reject(new Error((response && response.error) || '请求失败'));
          return;
        }
        resolve(StockMarket.parseQuotesResponse(response));
      }
    );
  });
};
