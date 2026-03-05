/* global StockMarket */

(function () {
  var REFRESH_INTERVAL = 5000;
  var watchlist = [];
  var quotes = {};
  var pendingCode = null;
  var pendingName = null;
  var dragId = null;
  var suppressCardClick = false;
  var pollTimer = null;
  var hasError = false;

  var statusEl = document.getElementById('status');
  var refreshBtn = document.getElementById('refresh-btn');
  var quotesListEl = document.getElementById('quotes-list');
  var quotesEmpty = document.getElementById('quotes-empty');
  var codeInput = document.getElementById('code-input');
  var searchResultsEl = document.getElementById('search-results');
  var searchStatusEl = document.getElementById('search-status');
  var queryError = document.getElementById('query-error');
  var addBtn = document.getElementById('add-btn');
  var searchDebounceTimer = null;
  var searchGeneration = 0;
  var searchResults = [];
  var activeSearchIndex = -1;
  var exportBtn = document.getElementById('export-btn');
  var importBtn = document.getElementById('import-btn');
  var importFile = document.getElementById('import-file');
  var importStatus = document.getElementById('import-status');

  function getCodes() {
    return watchlist
      .map(function (item) {
        return StockMarket.normalizeStockCode(item.code);
      })
      .filter(Boolean);
  }

  function updateStatus() {
    statusEl.className = 'status';
    statusEl.textContent = '';

    if (hasError) {
      statusEl.classList.add('error');
      statusEl.textContent = '⚠ 数据异常';
      return;
    }

    if (!StockMarket.shouldAutoRefresh(watchlist)) {
      statusEl.classList.add('warn');
      statusEl.textContent = '收盘';
    }
  }

  function fieldItem(label, value) {
    return (
      '<span class="quote-field">' +
      '<span class="quote-field-label">' +
      escapeHtml(label) +
      '</span>' +
      escapeHtml(value) +
      '</span>'
    );
  }

  function formatChangeInParens(change) {
    if (change == null || isNaN(parseFloat(change))) {
      return '（--）';
    }
    return '（' + StockMarket.formatChangeAmount(change) + '）';
  }

  function formatPercentSimple(changePercent) {
    if (changePercent == null || isNaN(parseFloat(changePercent))) {
      return '--';
    }
    var num = parseFloat(changePercent);
    var fixed = Math.abs(num).toFixed(StockMarket.PRICE_DECIMALS);
    if (num > 0) {
      return '+' + fixed + '%';
    }
    if (num < 0) {
      return '-' + fixed + '%';
    }
    return '0.000%';
  }

  function renderQuotes() {
    quotesListEl.innerHTML = '';
    quotesEmpty.hidden = watchlist.length > 0;

    watchlist.forEach(function (item) {
      var code = StockMarket.normalizeStockCode(item.code);
      var quote = quotes[code] || {};
      var changeClass = StockMarket.getChangeClass(quote.changePercent);
      var name = quote.name || item.name;
      var isPm = StockMarket.isPreciousMetalCode(code);
      var fmtPrice = function (value) {
        if (value == null || isNaN(parseFloat(value))) {
          return '--';
        }
        return isPm ? StockMarket.formatPmPrice(value, code) : StockMarket.formatPrice(value);
      };
      var unitSuffix = quote.unit ? ' ' + quote.unit : '';
      var priceText = quote.price != null ? fmtPrice(quote.price) + unitSuffix : '--';
      var changeParens = formatChangeInParens(quote.change);
      var changePercentText = formatPercentSimple(quote.changePercent);
      var openText = fmtPrice(quote.open);
      var prevCloseText = fmtPrice(quote.previousClose);
      var highText = fmtPrice(quote.high);
      var lowText = fmtPrice(quote.low);

      var li = document.createElement('li');
      li.className = 'quote-item';
      li.dataset.id = item.id;
      li.draggable = true;
      li.title = '点击查看详情';
      li.innerHTML =
        '<button type="button" class="quote-delete" title="删除" aria-label="删除">×</button>' +
        '<div class="quote-row">' +
        '<div class="quote-left">' +
        '<span class="quote-name">' +
        escapeHtml(name) +
        '</span>' +
        '<span class="quote-price-block">' +
        '<span class="quote-price">' +
        escapeHtml(priceText) +
        '</span>' +
        '<span class="quote-change-amt ' +
        changeClass +
        '">' +
        escapeHtml(changeParens) +
        '</span>' +
        '</span>' +
        '</div>' +
        '<div class="quote-right">' +
        fieldItem('H', highText) +
        fieldItem('O', openText) +
        '</div>' +
        '</div>' +
        '<div class="quote-row">' +
        '<div class="quote-left">' +
        '<span class="quote-code">' +
        escapeHtml(StockMarket.isPreciousMetalCode(code) ? (quote.unit || '元/克') : code) +
        '</span>' +
        '<span class="quote-change-pct ' +
        changeClass +
        '">' +
        escapeHtml(changePercentText) +
        '</span>' +
        '</div>' +
        '<div class="quote-right">' +
        fieldItem('L', lowText) +
        fieldItem('C', prevCloseText) +
        '</div>' +
        '</div>';

      li.querySelector('.quote-delete').addEventListener('click', function (event) {
        event.stopPropagation();
        handleDelete(item);
      });

      li.addEventListener('click', function () {
        if (suppressCardClick) {
          suppressCardClick = false;
          return;
        }
        chrome.tabs.create({ url: StockMarket.getSinaFinanceUrl(code) });
      });

      li.addEventListener('dragstart', function (event) {
        dragId = item.id;
        suppressCardClick = true;
        li.classList.add('dragging');
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', item.id);
      });
      li.addEventListener('dragend', function () {
        dragId = null;
        quotesListEl.querySelectorAll('.quote-item').forEach(function (node) {
          node.classList.remove('dragging', 'drag-before', 'drag-after');
          delete node.dataset.dropPosition;
        });
        setTimeout(function () {
          suppressCardClick = false;
        }, 100);
      });
      li.addEventListener('dragover', function (event) {
        event.preventDefault();
        if (dragId && dragId !== item.id) {
          var before = event.clientY < li.getBoundingClientRect().top + li.offsetHeight / 2;
          li.dataset.dropPosition = before ? 'before' : 'after';
          li.classList.toggle('drag-before', before);
          li.classList.toggle('drag-after', !before);
        }
      });
      li.addEventListener('dragleave', function () {
        li.classList.remove('drag-before', 'drag-after');
        delete li.dataset.dropPosition;
      });
      li.addEventListener('drop', function (event) {
        event.preventDefault();
        var position = li.dataset.dropPosition || 'before';
        li.classList.remove('drag-before', 'drag-after');
        delete li.dataset.dropPosition;
        if (dragId && dragId !== item.id) {
          reorderWatchlist(dragId, item.id, position === 'after');
        }
      });

      quotesListEl.appendChild(li);
    });

    updateStatus();
  }

  async function refreshQuotes() {
    var codes = getCodes();
    if (!codes.length) {
      quotes = {};
      renderQuotes();
      return;
    }

    refreshBtn.disabled = true;
    try {
      var data = await StockMarket.fetchQuotes(codes);
      hasError = false;
      quotes = data;
      await StockMarket.setCachedQuotes(quotes);
      renderQuotes();
    } catch (error) {
      hasError = true;
      renderQuotes();
    } finally {
      refreshBtn.disabled = false;
    }
  }

  function startPolling() {
    stopPolling();
    if (!watchlist.length || !StockMarket.shouldAutoRefresh(watchlist)) {
      return;
    }
    pollTimer = setInterval(function () {
      if (!StockMarket.shouldAutoRefresh(watchlist)) {
        stopPolling();
        updateStatus();
        return;
      }
      refreshQuotes();
    }, REFRESH_INTERVAL);
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function resetQueryState() {
    pendingCode = null;
    pendingName = null;
    addBtn.disabled = true;
    queryError.hidden = true;
    searchStatusEl.hidden = true;
  }

  function hideSearchResults() {
    searchResultsEl.hidden = true;
    searchResultsEl.innerHTML = '';
    searchResults = [];
    activeSearchIndex = -1;
  }

  function showError(message) {
    queryError.textContent = message || '未找到匹配的股票，请换个关键词';
    queryError.hidden = false;
    addBtn.disabled = true;
  }

  function selectSearchResult(item) {
    if (!item) {
      return;
    }

    hideSearchResults();
    resetQueryState();
    pendingCode = StockMarket.searchResultToWatchCode(item);
    pendingName = item.name;
    codeInput.value = item.name;
    addBtn.disabled = false;
    queryError.hidden = true;
  }

  function renderSearchResults(results) {
    searchResults = results || [];
    searchResultsEl.innerHTML = '';
    activeSearchIndex = -1;

    if (!searchResults.length) {
      searchResultsEl.hidden = true;
      return;
    }

    searchResults.forEach(function (item, index) {
      var li = document.createElement('li');
      li.dataset.index = String(index);
      li.innerHTML =
        '<div class="search-result-main">' +
        escapeHtml(item.name) +
        '</div>' +
        '<div class="search-result-sub">' +
        escapeHtml(StockMarket.formatSearchResultLabel(item)) +
        '</div>';

      li.addEventListener('mousedown', function (event) {
        event.preventDefault();
        selectSearchResult(item);
      });

      searchResultsEl.appendChild(li);
    });

    searchResultsEl.hidden = false;
  }

  function showLocalSearchPreview(query) {
    var localResults = StockMarket.searchLocal(query);
    if (localResults.length) {
      renderSearchResults(localResults);
    } else {
      hideSearchResults();
    }
  }

  function setSearchBusy(busy) {
    searchStatusEl.hidden = !busy;
    if (busy) {
      searchStatusEl.textContent = '搜索中...';
    }
  }

  async function runSearch(query) {
    var trimmed = query.trim();
    resetQueryState();
    hideSearchResults();

    if (!trimmed) {
      setSearchBusy(false);
      return;
    }

    var generation = ++searchGeneration;
    showLocalSearchPreview(trimmed);
    setSearchBusy(true);

    try {
      var results = await StockMarket.searchStocks(trimmed);
      if (generation !== searchGeneration) {
        return;
      }

      if (!results.length) {
        hideSearchResults();
        showError();
        return;
      }

      renderSearchResults(results);
      queryError.hidden = true;
    } catch (error) {
      if (generation !== searchGeneration) {
        return;
      }

      var message = error && error.message ? error.message : '';
      if (/403|拒绝|Forbidden/i.test(message)) {
        showError('接口访问被拒绝，请重新加载扩展后重试');
      } else if (/Receiving end does not exist|message port closed/i.test(message)) {
        showError('扩展后台未就绪，请重新加载扩展');
      } else if (StockMarket.searchLocal(trimmed).length) {
        renderSearchResults(StockMarket.searchLocal(trimmed));
        queryError.hidden = true;
      } else {
        showError('搜索失败，请稍后重试');
      }
    } finally {
      if (generation === searchGeneration) {
        setSearchBusy(false);
      }
    }
  }

  function scheduleSearch() {
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
    }

    var value = codeInput.value;
    if (!value.trim()) {
      searchGeneration += 1;
      resetQueryState();
      hideSearchResults();
      setSearchBusy(false);
      return;
    }

    showLocalSearchPreview(value.trim());
    searchDebounceTimer = setTimeout(function () {
      void runSearch(value);
    }, 180);
  }

  function moveSearchSelection(step) {
    if (!searchResults.length || searchResultsEl.hidden) {
      return;
    }

    activeSearchIndex += step;
    if (activeSearchIndex < 0) {
      activeSearchIndex = searchResults.length - 1;
    }
    if (activeSearchIndex >= searchResults.length) {
      activeSearchIndex = 0;
    }

    searchResultsEl.querySelectorAll('li').forEach(function (node, index) {
      node.classList.toggle('active', index === activeSearchIndex);
    });

    var activeNode = searchResultsEl.querySelector('li.active');
    if (activeNode) {
      activeNode.scrollIntoView({ block: 'nearest' });
    }
  }

  async function handleAdd() {
    if (!pendingCode || !pendingName) {
      return;
    }

    if (watchlist.length >= StockMarket.MAX_WATCHLIST) {
      showError('最多只能添加 ' + StockMarket.MAX_WATCHLIST + ' 支自选股');
      return;
    }

    var exists = watchlist.some(function (item) {
      return StockMarket.normalizeStockCode(item.code) === pendingCode;
    });
    if (exists) {
      showError('该股票已在自选列表中');
      return;
    }

    var newItem = StockMarket.toInternalWatchlistItem(
      StockMarket.toCanonicalWatchlistItem({ code: pendingCode, name: pendingName })
    );
    if (!newItem) {
      showError('无法识别该标的');
      return;
    }
    watchlist.push(newItem);

    await StockMarket.setWatchlist(watchlist);
    codeInput.value = '';
    resetQueryState();
    hideSearchResults();
    await refreshQuotes();
    startPolling();
  }

  async function reorderWatchlist(fromId, toId, insertAfter) {
    var fromIndex = watchlist.findIndex(function (item) {
      return item.id === fromId;
    });
    if (fromIndex < 0) {
      return;
    }

    var moved = watchlist.splice(fromIndex, 1)[0];
    var targetIndex = watchlist.findIndex(function (item) {
      return item.id === toId;
    });
    if (targetIndex < 0) {
      watchlist.splice(fromIndex, 0, moved);
      return;
    }
    watchlist.splice(targetIndex + (insertAfter ? 1 : 0), 0, moved);
    await StockMarket.setWatchlist(watchlist);
    renderQuotes();
  }

  function handleDelete(item) {
    var confirmed = window.confirm('确定移除 ' + item.name + ' 吗？');
    if (!confirmed) {
      return;
    }

    watchlist = watchlist.filter(function (entry) {
      return entry.id !== item.id;
    });

    StockMarket.setWatchlist(watchlist).then(function () {
      refreshQuotes();
      startPolling();
    });
  }

  function showImportStatus(message, isError) {
    importStatus.textContent = message;
    importStatus.hidden = !message;
    importStatus.classList.toggle('error', !!isError);
  }

  function handleExport() {
    if (!watchlist.length) {
      showImportStatus('暂无自选股可导出', true);
      return;
    }

    var payload = StockMarket.createWatchlistExport(watchlist);
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    var date = new Date().toISOString().slice(0, 10);

    link.href = url;
    link.download = 'stock-watchlist-' + date + '.json';
    link.click();
    URL.revokeObjectURL(url);
    showImportStatus('已导出 ' + watchlist.length + ' 支自选股');
  }

  function handleImportClick() {
    importFile.click();
  }

  async function handleImportFile(event) {
    var file = event.target.files && event.target.files[0];
    importFile.value = '';
    if (!file) {
      return;
    }
    try {
      if (file.size > 1024 * 1024) {
        throw new Error('文件不能超过 1 MB');
      }
      var raw = JSON.parse(await file.text());
      var imported = StockMarket.parseWatchlistTransfer(raw);
      if (watchlist.length && !window.confirm('导入将替换当前 ' + watchlist.length + ' 支自选股，是否继续？')) {
        return;
      }
      watchlist = imported;
      await StockMarket.setWatchlist(watchlist);
      await refreshQuotes();
      startPolling();
      showImportStatus('已导入 ' + imported.length + ' 支自选股');
    } catch (error) {
      showImportStatus((error && error.message) || '导入失败，请检查 JSON 文件', true);
    }
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  refreshBtn.addEventListener('click', refreshQuotes);
  addBtn.addEventListener('click', handleAdd);
  codeInput.addEventListener('input', scheduleSearch);
  codeInput.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveSearchSelection(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveSearchSelection(-1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (activeSearchIndex >= 0 && searchResults[activeSearchIndex]) {
        selectSearchResult(searchResults[activeSearchIndex]);
        return;
      }
      if (searchResults.length === 1) {
        selectSearchResult(searchResults[0]);
        return;
      }
      if (searchResults.length > 0) {
        selectSearchResult(searchResults[0]);
        return;
      }
      void runSearch(codeInput.value);
    }
    if (event.key === 'Escape') {
      hideSearchResults();
    }
  });
  codeInput.addEventListener('blur', function () {
    setTimeout(hideSearchResults, 150);
  });
  exportBtn.addEventListener('click', handleExport);
  importBtn.addEventListener('click', handleImportClick);
  importFile.addEventListener('change', handleImportFile);

  async function migrateWatchlistNames() {
    var changed = false;
    watchlist = watchlist.map(function (item) {
      var code = StockMarket.normalizeStockCode(item.code);
      var displayName = code && StockMarket.PM_CNY_NAMES[code];
      if (displayName && item.name !== displayName) {
        changed = true;
        return Object.assign({}, item, { code: code, name: displayName });
      }
      return item;
    });
    if (changed) {
      await StockMarket.setWatchlist(watchlist);
    }
  }

  async function init() {
    watchlist = await StockMarket.getWatchlist();
    await migrateWatchlistNames();
    quotes = StockMarket.sanitizeCachedQuotes(await StockMarket.getCachedQuotes());
    renderQuotes();
    await refreshQuotes();
    startPolling();
  }

  init();
})();
