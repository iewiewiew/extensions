/* global StockMarket */
importScripts('../shared/utils.js', '../shared/search.js');

var SINA_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

var SINA_REFERER = 'https://finance.sina.com.cn/';

async function fetchSinaText(url) {
  var response = await fetch(url, {
    method: 'GET',
    headers: {
      'User-Agent': SINA_USER_AGENT
    },
    referrer: SINA_REFERER,
    referrerPolicy: 'unsafe-url',
    cache: 'no-cache'
  });

  var buffer = await response.arrayBuffer();
  var text;

  try {
    text = new TextDecoder('gbk').decode(buffer);
  } catch (error) {
    text = new TextDecoder('utf-8').decode(buffer);
  }

  if (!response.ok || /^Forbidden/i.test(text.trim())) {
    throw new Error('HTTP ' + response.status);
  }

  if (/access denied/i.test(text)) {
    throw new Error('接口访问被拒绝');
  }

  return text;
}

async function fetchSinaQuotes(codes) {
  var normalized = codes
    .map(function (code) {
      return StockMarket.normalizeStockCode(code);
    })
    .filter(Boolean);

  if (normalized.length === 0) {
    return {};
  }

  // 与 docs/docs.md curl 示例一致：
  // curl -H "User-Agent: ..." -H "Referer: https://finance.sina.com.cn/" \
  //   http://hq.sinajs.cn/list=sh600519
  var requestCodes = normalized.map(StockMarket.toSinaRequestCode);
  if (StockMarket.needsFxRate(normalized)) {
    requestCodes.push('USDCNY');
  }

  var url = 'http://hq.sinajs.cn/list=' + requestCodes.join(',');
  return fetchSinaText(url);
}

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.type === 'FETCH_QUOTES') {
    fetchSinaQuotes(message.codes || [])
      .then(function (raw) {
        sendResponse({ ok: true, raw: raw });
      })
      .catch(function (error) {
        sendResponse({ ok: false, error: error.message || '网络异常' });
      });
    return true;
  }

  if (message.type === 'SEARCH_STOCKS') {
    StockMarket.searchAll(message.query || '', fetchSinaText)
      .then(function (results) {
        sendResponse({ ok: true, results: results });
      })
      .catch(function (error) {
        sendResponse({ ok: false, error: error.message || '搜索失败' });
      });
    return true;
  }

  return false;
});
