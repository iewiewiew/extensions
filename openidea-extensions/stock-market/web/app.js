//! 行情窗页面：表格、搜索、拖拽排序、分时/K 线、贵金属单位切换。
//!
//! 页面无网络与 IDE API：取数、图表都通过 openidea.postMessage 交给插件，
//! 插件用 host::post_view_message 回推快照与图表数据。

const SVG_NS = "http://www.w3.org/2000/svg";

const view = {
  rows: [],
  watchlist: [],
  quotes: [],
  sort: { column: null, direction: 1 },
  selected: null,
  config: { refreshInterval: 5, autoRefresh: true, defaultMarket: "CN" },
  trading: false,
  timer: null,
  failures: 0,
  busy: false,
  tipTimer: null,
  tipEvent: null,
  chart: { key: null, kind: "minute", data: null, geom: null, timer: null, reloadAfterRefresh: false },
};

function post(payload) {
  try {
    openidea.postMessage(JSON.stringify(payload));
  } catch (error) {
    setState("无法连接插件：" + error);
  }
}

function setState(text) {
  const state = document.getElementById("state");
  state.textContent = text;
  state.hidden = !text;
}

function quoteKey(row) {
  return row.market + ":" + row.symbol;
}

function isPreciousMetal(row) {
  return row.market === "PM";
}

const PRICE_DIGITS = 3;

function numberText(row, value) {
  const number = Number(value);
  if (!isFinite(number) || number <= 0) return "—";
  return number.toFixed(PRICE_DIGITS);
}

function displayPrice(row) {
  return numberText(row, row.price);
}

function displayChange(row) {
  const value = Number(row.change);
  if (!isFinite(value)) return "—";
  return (value > 0 ? "+" : "") + value.toFixed(PRICE_DIGITS);
}

function fmtPct(value) {
  const number = Number(value);
  if (!isFinite(number)) return "—";
  return (number > 0 ? "+" : "") + number.toFixed(2) + "%";
}

function arrow(pct) {
  const value = Number(pct);
  if (!isFinite(value) || value === 0) return "—";
  return value > 0 ? "▲" : "▼";
}

function changeClass(pct) {
  const value = Number(pct);
  if (!isFinite(value) || value === 0) return "flat";
  return value > 0 ? "up" : "down";
}

function rowTipExtras(row) {
  const high = Number(row.high);
  const low = Number(row.low);
  const previous = Number(row.prevClose);
  const amplitude = (high - low) / previous * 100;
  const amount = Number(row.amount);
  const entries = [];
  if (low > 0 && high >= low && previous > 0 && Number.isFinite(amplitude)) {
    entries.push(["振幅", amplitude.toFixed(2) + "%"]);
  }
  // 仅展示已确认以人民币元计的 A 股及指数成交额。
  if (row.market === "CN" && Number.isFinite(amount) && amount > 0) {
    const [scale, unit] = amount >= 1e8 ? [1e8, "亿元"] : amount >= 1e4 ? [1e4, "万元"] : [1, "元"];
    entries.push(["成交额", (amount / scale).toFixed(2) + " " + unit]);
  }
  return entries;
}

const ROW_TIP_DELAY_MS = 700;

function scheduleRowTip(row, event) {
  view.tipEvent = event;
  if (view.tipTimer) clearTimeout(view.tipTimer);
  // 换行时先收起旧浮层，避免 400ms 里显示上一行的内容。
  document.getElementById("row-tip").hidden = true;
  view.tipTimer = setTimeout(() => {
    view.tipTimer = null;
    showRowTip(row, view.tipEvent);
  }, ROW_TIP_DELAY_MS);
}

function showRowTip(row, event) {
  const tip = document.getElementById("row-tip");
  tip.replaceChildren();

  const head = document.createElement("div");
  head.className = "tip-head";
  head.textContent = (row.name || row.symbol) + " · " + row.symbol + (row.unit ? " · " + row.unit : "");
  tip.appendChild(head);

  if (Number.isFinite(Number(row.price)) && Number(row.price) > 0) {
    const summary = document.createElement("div");
    summary.className = changeClass(row.changePct);
    summary.textContent = [displayPrice(row), row.changePct == null ? "" : fmtPct(row.changePct),
      row.change == null ? "" : displayChange(row)].filter(Boolean).join("  ·  ");
    tip.appendChild(summary);
  }

  const grid = document.createElement("div");
  grid.className = "tip-grid";
  const entries = [
    ["最高", row.high],
    ["最低", row.low],
    ["昨收", row.prevClose],
    ["今开", row.open],
  ].map(([label, value]) => [label, numberText(row, value)]).concat(rowTipExtras(row));
  for (const [label, value] of entries) {
    const name = document.createElement("span");
    name.className = "tip-label";
    name.textContent = label;
    const shown = document.createElement("span");
    shown.className = "tip-value";
    shown.textContent = value;
    const pair = document.createElement("div");
    pair.className = "tip-pair";
    pair.append(name, shown);
    grid.appendChild(pair);
  }
  tip.appendChild(grid);

  tip.hidden = false;
  moveRowTip(event);
}

function moveRowTip(event) {
  const tip = document.getElementById("row-tip");
  if (tip.hidden) return;
  const pad = 12;
  const width = tip.offsetWidth || 160;
  const height = tip.offsetHeight || 96;
  // 默认在光标下方；下方放不下时（最后一行）翻到光标上方，保证不被窗口/iframe 裁掉。
  let x = event.clientX + pad;
  let y = event.clientY + pad + 4;
  if (x + width > window.innerWidth - 4) x = window.innerWidth - width - 4;
  if (y + height > window.innerHeight - 4) {
    y = event.clientY - height - pad - 4;
  }
  tip.style.left = Math.max(4, x) + "px";
  tip.style.top = Math.max(4, y) + "px";
}

function hideRowTip() {
  if (view.tipTimer) {
    clearTimeout(view.tipTimer);
    view.tipTimer = null;
  }
  document.getElementById("row-tip").hidden = true;
}

function visibleRows() {
  const rows = view.rows.slice();
  const { column, direction } = view.sort;
  if (column) {
    rows.sort((a, b) => {
      const left = column === "pct" ? Number(a.changePct) : Number(a.price);
      const right = column === "pct" ? Number(b.changePct) : Number(b.price);
      return ((isFinite(left) ? left : -Infinity) - (isFinite(right) ? right : -Infinity)) * direction;
    });
  }
  return rows;
}

function render() {
  const body = document.getElementById("rows");
  const empty = document.getElementById("empty");
  const rows = visibleRows();
  body.replaceChildren();
  empty.hidden = rows.length > 0;
  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.dataset.key = quoteKey(row);
    if (view.selected === quoteKey(row)) tr.classList.add("selected");

    const instrument = document.createElement("td");
    instrument.className = "instrument";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = row.name || row.symbol;
    instrument.appendChild(name);
    if (!view.sort.column && rows.length > 1) {
      instrument.classList.add("drag-handle");
      instrument.addEventListener("pointerdown", (event) => startReorder(event, tr));
    }
    tr.appendChild(instrument);

    const cells = [displayPrice(row), arrow(row.changePct) + " " + fmtPct(row.changePct), displayChange(row)];
    cells.forEach((text, index) => {
      const td = document.createElement("td");
      td.textContent = text;
      // 现价、涨跌幅、涨跌额都按涨跌方向着色；平盘用默认前景色。
      td.classList.add(changeClass(row.changePct));
      if (index >= 0) td.dataset.field = ["price", "pct", "change"][index];
      tr.appendChild(td);
    });
    tr.addEventListener("mouseenter", (event) => scheduleRowTip(row, event));
    tr.addEventListener("mousemove", (event) => {
      view.tipEvent = event;
      if (!document.getElementById("row-tip").hidden) moveRowTip(event);
    });
    tr.addEventListener("mouseleave", hideRowTip);
    tr.addEventListener("click", () => {
      view.selected = quoteKey(row);
      render();
      if (view.chart.key === view.selected) closeChart();
      else loadChart(row);
    });
    tr.addEventListener("dblclick", () => post({ op: "open", key: quoteKey(row) }));
    body.appendChild(tr);
  }


  document.getElementById("trading").textContent = view.trading ? "交易时段" : "非交易时段";
}

function startReorder(event, row) {
  if (event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  hideRowTip();
  const handle = event.currentTarget;
  const fromKey = row.dataset.key;
  const pointerId = event.pointerId;
  let target = null;
  let after = false;
  handle.setPointerCapture(pointerId);

  function clearTarget() {
    target?.classList.remove("drop-before", "drop-after");
    target = null;
  }

  function move(event) {
    if (event.pointerId !== pointerId) return;
    clearTarget();
    const candidate = document.elementFromPoint(event.clientX, event.clientY)?.closest("#rows tr");
    if (!candidate || candidate === row) return;
    const bounds = candidate.getBoundingClientRect();
    after = event.clientY > bounds.top + bounds.height / 2;
    target = candidate;
    target.classList.add(after ? "drop-after" : "drop-before");
  }

  function finish(event) {
    if (event.pointerId !== pointerId) return;
    if (event.type === "pointerup") {
      move(event);
      if (target) {
        const suppressClick = (event) => event.stopPropagation();
        handle.addEventListener("click", suppressClick, { once: true });
        setTimeout(() => handle.removeEventListener("click", suppressClick), 0);
        reorder(fromKey, target.dataset.key, after);
      }
    }
    clearTarget();
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", finish);
    handle.removeEventListener("lostpointercapture", finish);
  }
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("lostpointercapture", finish);
}

function reorder(fromKey, toKey, after) {
  if (fromKey === toKey || view.sort.column) return;
  const order = view.rows.map(quoteKey);
  const from = order.indexOf(fromKey);
  const to = order.indexOf(toKey);
  if (from < 0 || to < 0) return;
  order.splice(from, 1);
  order.splice(to - (from < to ? 1 : 0) + (after ? 1 : 0), 0, fromKey);
  if (order.every((key, index) => key === quoteKey(view.rows[index]))) return;
  post({ op: "reorder", keys: order });
}

function sendSearch(query) {
  if (!query.trim()) {
    document.getElementById("results").hidden = true;
    return;
  }
  setState("搜索「" + query + "」…");
  post({ op: "search", query });
}

function renderResults(items) {
  const box = document.getElementById("results");
  box.replaceChildren();
  if (!items || !items.length) {
    box.hidden = true;
    setState("没有匹配的标的");
    return;
  }
  for (const item of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "result";
    button.textContent = item.name + " · " + item.symbol + " · " + item.market;
    button.addEventListener("click", () => {
      box.hidden = true;
      document.getElementById("query").value = "";
      post({ op: "add", market: item.market, symbol: item.symbol, name: item.name });
    });
    box.appendChild(button);
  }
  box.hidden = false;
}

function applySnapshot(snapshot) {
  view.config = Object.assign({}, view.config, snapshot.config || {});
  view.trading = Boolean(snapshot.trading);
  view.watchlist = snapshot.watchlist || [];
  view.quotes = snapshot.quotes || [];
  view.rows = view.watchlist.map((item) => {
    const quote = view.quotes.find((entry) => quoteKey(entry) === quoteKey(item)) || {};
    return Object.assign(
      { market: item.market, symbol: item.symbol, name: item.name, price: 0, change: 0, changePct: 0, unit: null },
      quote,
      { market: item.market, symbol: item.symbol, name: item.name || quote.name, cached: Boolean(snapshot.error) }
    );
  });
  if (!view.rows.some((row) => quoteKey(row) === view.selected)) {
    view.selected = null;
    closeChart();
  }
  render();
  if (snapshot.error) setState(snapshot.error);
  else setState(snapshot.notice || "");
  scheduleRefresh();
  if (view.chart.reloadAfterRefresh && !document.getElementById("chart-pane").hidden) {
    view.chart.reloadAfterRefresh = false;
    const row = view.rows.find((entry) => quoteKey(entry) === view.chart.key);
    if (row) loadChart(row);
  }
}

function scheduleRefresh() {
  if (view.timer) clearTimeout(view.timer);
  const seconds = Math.max(5, Math.min(300, Number(view.config.refreshInterval) || 5));
  const enabled = Boolean(view.config.autoRefresh) && view.watchlist.length > 0;
  if (!enabled) {
    view.timer = null;
    return;
  }
  view.timer = setTimeout(tick, (view.trading || hasPreciousMetal() ? seconds : 60) * 1000);
}

function hasPreciousMetal() {
  return view.watchlist.some((item) => item.market === "PM");
}

function tick() {
  if (document.visibilityState === "hidden" || view.busy) {
    scheduleRefresh();
    return;
  }
  view.busy = true;
  post({ op: "refresh" });
  // 避免宿主丢失回包时永远停在 busy 状态。
  view.timer = setTimeout(() => {
    view.busy = false;
    scheduleRefresh();
  }, 15000);
}

function requestExport() {
  post({ op: "export" });
}

async function requestImport() {
  try {
    const file = await openidea.openFile({ filters: [{ name: "自选股 JSON", extensions: ["json"] }] });
    if (!file || !file.data) return;
    const text = new TextDecoder("utf-8").decode(file.data);
    post({ op: "import", json: text });
  } catch (error) {
    setState("导入失败：" + error);
  }
}

async function saveExport(data) {
  try {
    const path = await openidea.saveFile({
      name: "stock-watchlist-" + new Date().toISOString().slice(0, 10) + ".json",
      data,
      filters: [{ name: "自选股 JSON", extensions: ["json"] }],
    });
    setState(path ? "已导出 " + view.rows.length + " 只" : "已取消导出");
  } catch (error) {
    setState("导出失败：" + error);
  }
}

// ---------------------------------------------------------------- 图表

function svgEl(name, attrs) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function closeChart() {
  clearTimeout(view.chart.timer);
  view.chart.timer = null;
  view.chart.key = null;
  view.chart.reloadAfterRefresh = false;
  view.chart.data = null;
  view.chart.geom = null;
  document.getElementById("chart-pane").hidden = true;
  document.getElementById("chart-tip").hidden = true;
}

function loadChart(row) {
  if (!row) return;
  if (isPreciousMetal(row)) {
    closeChart();
    setState("贵金属没有分时/K 线，直接看四列报价即可");
    return;
  }
  view.chart.key = quoteKey(row);
  view.chart.data = null;
  view.chart.geom = null;
  clearTimeout(view.chart.timer);
  document.getElementById("chart").replaceChildren();
  document.getElementById("chart-pane").hidden = false;
  document.getElementById("chart-title").textContent = (row.name || row.symbol) + " · 加载中…";
  view.chart.timer = setTimeout(() => showChartFailure("请求超时，请重试"), 15000);
  markTab(view.chart.kind);
  post({ op: "chart", key: view.chart.key, kind: view.chart.kind });
}

function showChartFailure(text) {
  if (view.chart.timer === null) return;
  clearTimeout(view.chart.timer);
  view.chart.timer = null;
  document.getElementById("chart-title").textContent = kindLabel(view.chart.kind) + " · " + text;
}

function markTab(kind) {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.kind === kind);
  });
}

function kindLabel(kind) {
  return { minute: "分时", day: "日K", week: "周K", month: "月K" }[kind] || kind;
}

function renderChart() {
  const pane = document.getElementById("chart-pane");
  if (pane.hidden || !view.chart.data) return;
  const svg = document.getElementById("chart");
  const width = Math.max(160, svg.clientWidth || pane.clientWidth || 320);
  const height = Math.max(120, svg.clientHeight || 150);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.replaceChildren();

  const data = view.chart.data;
  if (data.kind === "minute") drawMinute(svg, width, height, data);
  else drawCandles(svg, width, height, data);
}

function yScale(values, height, pad, extra) {
  const all = extra ? values.concat([extra]) : values;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || Math.max(1, Math.abs(max) * 0.01);
  const plotTop = pad.t;
  const plotBottom = height - pad.b;
  const plotHeight = plotBottom - plotTop;
  const y = (value) => plotBottom - ((value - min) / span) * plotHeight;
  return { y, min, max };
}

function drawMinute(svg, width, height, data) {
  const pad = { l: 8, r: 8, t: 10, b: 18 };
  const points = data.points || [];
  const prices = points.map((point) => Number(point.p));
  const { y } = yScale(prices, height, pad, Number(data.preClose) || undefined);
  const plotWidth = width - pad.l - pad.r;
  const x = (index) => pad.l + (points.length <= 1 ? 0 : (index / (points.length - 1)) * plotWidth);

  const preClose = Number(data.preClose);
  if (isFinite(preClose) && preClose > 0) {
    svg.appendChild(
      svgEl("line", {
        x1: pad.l,
        y1: y(preClose),
        x2: width - pad.r,
        y2: y(preClose),
        stroke: "currentColor",
        "stroke-opacity": 0.35,
        "stroke-dasharray": "4 3",
      })
    );
  }

  const path = points.map((point, index) => `${index ? "L" : "M"}${x(index)},${y(Number(point.p))}`).join(" ");
  const area = `${path} L${x(points.length - 1)},${height - pad.b} L${x(0)},${height - pad.b} Z`;
  const rising = points.length && Number(points[points.length - 1].p) >= preClose;
  const color = rising ? "#d13438" : "#107c10";
  svg.appendChild(svgEl("path", { d: area, fill: color, "fill-opacity": 0.12, stroke: "none" }));
  svg.appendChild(svgEl("path", { d: path, fill: "none", stroke: color, "stroke-width": 1.4 }));

  const first = points[0];
  const last = points[points.length - 1];
  if (first) {
    svg.appendChild(svgEl("text", { x: pad.l, y: height - 4, "font-size": 10, fill: "currentColor", "fill-opacity": 0.6 }));
    svg.lastChild.textContent = first.t;
    svg.appendChild(svgEl("text", { x: width - pad.r, y: height - 4, "text-anchor": "end", "font-size": 10, fill: "currentColor", "fill-opacity": 0.6 }));
    svg.lastChild.textContent = last.t;
  }
  const top = Math.max(...prices);
  const bottom = Math.min(...prices);
  svg.appendChild(svgEl("text", { x: pad.l + 2, y: pad.t + 8, "font-size": 10, fill: "currentColor", "fill-opacity": 0.55 }));
  svg.lastChild.textContent = top.toFixed(2);
  svg.appendChild(svgEl("text", { x: pad.l + 2, y: height - pad.b - 2, "font-size": 10, fill: "currentColor", "fill-opacity": 0.55 }));
  svg.lastChild.textContent = bottom.toFixed(2);

  view.chart.geom = { kind: "minute", pad, width, height, x, y, points, preClose };
}

function drawCandles(svg, width, height, data) {
  const pad = { l: 8, r: 8, t: 8, b: 18 };
  const candles = data.candles || [];
  if (!candles.length) return;
  const highs = candles.map((candle) => Number(candle.h));
  const lows = candles.map((candle) => Number(candle.l));
  const { y } = yScale(highs.concat(lows), height, pad);
  const plotWidth = width - pad.l - pad.r;
  const step = plotWidth / candles.length;
  const bodyWidth = Math.max(1, step * 0.6);

  for (const [index, candle] of candles.entries()) {
    const open = Number(candle.o);
    const close = Number(candle.c);
    const high = Number(candle.h);
    const low = Number(candle.l);
    const rising = close >= open;
    const color = rising ? "#d13438" : "#107c10";
    const center = pad.l + step * index + step / 2;
    svg.appendChild(
      svgEl("line", {
        x1: center,
        y1: y(high),
        x2: center,
        y2: y(low),
        stroke: color,
        "stroke-width": 0.8,
      })
    );
    const top = y(Math.max(open, close));
    const bottom = y(Math.min(open, close));
    svg.appendChild(
      svgEl("rect", {
        x: center - bodyWidth / 2,
        y: top,
        width: bodyWidth,
        height: Math.max(1, bottom - top),
        fill: rising ? color : "transparent",
        stroke: color,
        "stroke-width": 0.8,
      })
    );
  }

  const first = candles[0];
  const last = candles[candles.length - 1];
  svg.appendChild(svgEl("text", { x: pad.l, y: height - 4, "font-size": 10, fill: "currentColor", "fill-opacity": 0.6 }));
  svg.lastChild.textContent = first.t;
  svg.appendChild(svgEl("text", { x: width - pad.r, y: height - 4, "text-anchor": "end", "font-size": 10, fill: "currentColor", "fill-opacity": 0.6 }));
  svg.lastChild.textContent = last.t;
  view.chart.geom = { kind: "candle", pad, width, height, step, candles };
}

function hoverTip(event) {
  const geom = view.chart.geom;
  const tip = document.getElementById("chart-tip");
  if (!geom || !view.chart.data) {
    tip.hidden = true;
    return;
  }
  const rect = document.getElementById("chart").getBoundingClientRect();
  const x = event.clientX - rect.left;
  if (geom.kind === "minute") {
    const ratio = (x - geom.pad.l) / (geom.width - geom.pad.l - geom.pad.r);
    const index = Math.max(0, Math.min(geom.points.length - 1, Math.round(ratio * (geom.points.length - 1))));
    const point = geom.points[index];
    if (!point) return;
    const price = Number(point.p);
    const pct = geom.preClose > 0 ? ((price - geom.preClose) / geom.preClose) * 100 : 0;
    tip.textContent = point.t + "  " + price.toFixed(PRICE_DIGITS) + "  " + fmtPct(pct);
    tip.hidden = false;
  } else {
    const ratio = (x - geom.pad.l) / (geom.width - geom.pad.l - geom.pad.r);
    const index = Math.max(0, Math.min(geom.candles.length - 1, Math.floor(ratio * geom.candles.length)));
    const candle = geom.candles[index];
    if (!candle) return;
    tip.textContent = candle.t + "  开" + Number(candle.o).toFixed(PRICE_DIGITS) + " 收" + Number(candle.c).toFixed(PRICE_DIGITS);
    tip.hidden = false;
  }
}

function bind() {
  document.getElementById("refresh").addEventListener("click", () => {
    if (!view.busy) {
      view.busy = true;
      view.chart.reloadAfterRefresh = !document.getElementById("chart-pane").hidden;
      post({ op: "refresh" });
    }
  });
  document.getElementById("search").addEventListener("click", () =>
    sendSearch(document.getElementById("query").value)
  );
  document.getElementById("query").addEventListener("keydown", (event) => {
    if (event.key === "Enter") sendSearch(event.target.value);
  });
  document.getElementById("remove").addEventListener("click", () => {
    if (view.selected) post({ op: "remove", key: view.selected });
  });
  document.getElementById("import").addEventListener("click", requestImport);
  document.getElementById("export").addEventListener("click", requestExport);
  document.getElementById("chart-close").addEventListener("click", closeChart);
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      view.chart.kind = tab.dataset.kind;
      const row = view.rows.find((entry) => quoteKey(entry) === view.selected);
      if (row) loadChart(row);
    });
  });
  document.getElementById("chart").addEventListener("mousemove", hoverTip);
  document.getElementById("chart").addEventListener("mouseleave", () => {
    document.getElementById("chart-tip").hidden = true;
  });
  document
    .querySelectorAll("th[data-sort]")
    .forEach((th) =>
      th.addEventListener("click", () => {
        const column = th.dataset.sort;
        const sameColumn = view.sort.column === column;
        view.sort.column = sameColumn && view.sort.direction === -1 ? null : column;
        view.sort.direction = sameColumn && view.sort.direction === 1 ? -1 : 1;
        render();
      })
    );
}

if (typeof openidea !== "undefined") {
  openidea.onMessage((text) => {
    let message;
    try {
      message = JSON.parse(text);
    } catch (error) {
      return;
    }
    switch (message.op) {
      case "snapshot":
        view.busy = false;
        view.failures = 0;
        applySnapshot(message);
        break;
      case "searchResults":
        document.getElementById("query").value = message.query || "";
        renderResults(message.items);
        break;
      case "chartData":
        if (message.key !== view.chart.key || message.kind !== view.chart.kind) return;
        clearTimeout(view.chart.timer);
        view.chart.timer = null;
        view.chart.data = message;
        document.getElementById("chart-title").textContent =
          (message.name || "") + " · " + kindLabel(message.kind);
        renderChart();
        break;
      case "exportData":
        saveExport(message.json);
        break;
      case "notice":
        if (message.text?.startsWith("图表数据不可用：")) {
          showChartFailure("暂无数据，请检查东方财富网络权限或稍后重试");
        }
        setState(message.text || "");
        break;
      default:
        break;
    }
  });
}

bind();
post({ op: "ready" });
