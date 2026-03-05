/* Markdown 长图 · 页面侧：排版量高 → 3x 分片光栅化 → 交给插件拼装 → 保存对话框 */
"use strict";

const W = 360;           // 版式宽度（CSS px），导出 1080px
const SCALE = 3;
const SLICE = 333;       // 每片最多 999 设备像素，限制单次 WASM 调用的编解码量
const CHUNK = 180000;    // 单条消息里 base64 的上限（字符数）
const MAX_PARTS_SHOWN = 6;

const stage = document.getElementById("stage");
const stateEl = document.getElementById("state");
const barEl = document.getElementById("bar");
const trackEl = document.getElementById("track");
const hintEl = document.getElementById("hint");
const previewEl = document.getElementById("preview");
const notesEl = document.getElementById("notes");
const planEl = document.getElementById("plan");
const planSumEl = document.getElementById("plan-sum");
const planListEl = document.getElementById("plan-list");
const planMoreEl = document.getElementById("plan-more");
const cssText = document.getElementById("docstyle").textContent;

let activeId = null;
let lastName = null;
let pageEl = null;
let fullH = 0;
let maxSlices = 800;
let busy = false;
let awaitingPng = false;
let runToken = 0;
let pendingSaveName = null;
let pngParts = [];
let previewSlices = [];
let pendingAck = null;
let waitTimer = null;

const BAD_TAGS = new Set(["SCRIPT", "IFRAME", "OBJECT", "EMBED", "LINK", "META", "BASE", "FORM"]);

function post(msg) {
  openidea.postMessage(JSON.stringify(msg));
}

function message(errText) {
  return errText && errText.message ? errText.message : String(errText);
}

function setState(text, error) {
  stateEl.textContent = text;
  stateEl.classList.toggle("err", !!error);
}

function clearWait() {
  if (waitTimer) { clearTimeout(waitTimer); waitTimer = null; }
}

function setBusy(on) {
  busy = on;
  if (!on) {
    awaitingPng = false;
    pngParts = [];
    previewSlices = [];
  }
}

function resetPreview() {
  previewEl.hidden = true;
  previewEl.replaceChildren();
  trackEl.hidden = false;
}

function resetDialog() {
  runToken++;
  clearWait();
  pendingAck?.reject(new Error("被新的导出打断"));
  setBusy(false);
  resetPreview();
  setBar(0);
  clearPlan();
}

function setBar(ratio) {
  barEl.style.width = Math.max(0, Math.min(1, ratio)) * 100 + "%";
}

function bytesOf(base64) {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 页面侧再挡一层：插件已做白名单，这里去掉脚本、事件属性与 javascript: 链接。 */
function sanitize(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const el of doc.body.querySelectorAll("*")) {
    if (BAD_TAGS.has(el.tagName)) {
      el.remove();
      continue;
    }
    for (const { name, value } of Array.from(el.attributes)) {
      const attribute = name.toLowerCase();
      if (attribute.startsWith("on") ||
          (attribute === "href" && /^\s*(javascript|vbscript|data:text\/html):/i.test(value))) {
        el.removeAttribute(name);
      }
    }
  }
  return doc.body.childNodes;
}

function noteBox(text) {
  const box = document.createElement("div");
  box.className = "img-skip";
  box.textContent = text;
  return box;
}

function replaceBroken(img) {
  if (!img.parentNode) return;
  const alt = (img.getAttribute("alt") || "").trim();
  img.replaceWith(noteBox(alt ? "图片未显示：" + alt : "图片未显示"));
}

async function waitImages() {
  const imgs = Array.from(pageEl.querySelectorAll("img"));
  await Promise.all(imgs.map((img) => new Promise((res) => {
    let settled = false;
    const done = () => { if (!settled) { settled = true; res(null); } };
    if (img.complete) {
      if (!img.naturalWidth && img.getAttribute("src")) replaceBroken(img);
      return done();
    }
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", () => { replaceBroken(img); done(); }, { once: true });
    setTimeout(done, 10000);
  })));
}

function buildPage(html) {
  const page = document.createElement("div");
  page.className = "page";
  page.append(...sanitize(html));
  renderContents(page);
  stage.replaceChildren(page);
  return page;
}

function renderContents(page) {
  const marker = Array.from(page.children).find((el) =>
    el.tagName === "P" && !el.children.length && /^\[toc\]$/i.test(el.textContent.trim()));
  if (!marker) return;
  const headings = page.querySelectorAll("h1,h2,h3,h4,h5,h6");
  const manualContents = Array.from(page.children).some((el) =>
    el.matches("ol,ul") && el.querySelectorAll('a[href^="#"]').length > 1);
  if (manualContents || !headings.length) {
    marker.remove();
    return;
  }
  const contents = document.createElement("ul");
  contents.className = "contents";
  for (const heading of headings) {
    const item = document.createElement("li");
    item.style.marginInlineStart = (Number(heading.tagName[1]) - 1) * 0.75 + "em";
    item.textContent = heading.textContent;
    contents.append(item);
  }
  marker.replaceWith(contents);
}

function decodedSource(src) {
  try {
    return decodeURIComponent(src);
  } catch {
    return src;
  }
}

function replaceSkipped(skipped) {
  if (!skipped || !skipped.length) return;
  const reasons = new Map();
  for (const item of skipped) {
    if (!item || typeof item.url !== "string") continue;
    reasons.set(item.url, item.reason || "超出预算");
  }
  for (const img of Array.from(pageEl.querySelectorAll("img"))) {
    const src = img.getAttribute("src") || "";
    const reason = reasons.get(src) || reasons.get(decodedSource(src));
    if (!reason) continue;
    const alt = (img.getAttribute("alt") || "").trim();
    img.replaceWith(noteBox("图片已跳过：" + (alt || "未命名图片") + "（" + reason + "）"));
  }
}

function showNotes(skipped) {
  if (!skipped || !skipped.length) {
    notesEl.hidden = true;
    notesEl.textContent = "";
    return;
  }
  notesEl.hidden = false;
  notesEl.innerHTML = "";
  const head = document.createElement("div");
  head.innerHTML = "跳过 <b>" + skipped.length + "</b> 张图片，其余内容照常导出：";
  notesEl.appendChild(head);
  for (const item of skipped) {
    const line = document.createElement("div");
    const name = document.createElement("code");
    name.textContent = item.url || "?";
    const why = document.createElement("span");
    why.className = "why";
    why.textContent = " — " + (item.reason || "超出预算");
    line.append(name, why);
    notesEl.appendChild(line);
  }
}

function chapterCuts() {
  const pageTop = pageEl.getBoundingClientRect().top;
  const cuts = [];
  for (const el of pageEl.querySelectorAll("h1,h2")) {
    const y = Math.round(el.getBoundingClientRect().top - pageTop);
    // 页首的大标题不算切分点，否则会切出一条只有标题的碎篇
    if (y > 120) cuts.push({ y, title: (el.textContent || "").trim().slice(0, 28) });
  }
  return cuts;
}

/** 按 h1/h2 边界贪心分段，每篇不超过 maxSlices 片。 */
function buildPlan(total, maxSlices) {
  const cuts = chapterCuts();
  const bounds = [0, ...cuts.map((c) => c.y).filter((y) => y > 0 && y < total), total];
  const parts = [];
  let current = null;
  const slicesOf = (a, b) => Math.max(0, Math.ceil((b - a) / SLICE));
  const close = () => { if (current && current.to > current.from) parts.push(current); current = null; };
  for (let i = 1; i < bounds.length; i++) {
    const from = bounds[i - 1];
    const to = bounds[i];
    if (to <= from) continue;
    // 段落标题取自「开始这个段落的那个标题」，否则会错标成下一章的标题
    const hit = cuts.find((c) => c.y === from);
    const title = hit ? hit.title : null;
    const slices = slicesOf(from, to);
    if (slices > maxSlices) {
      close();
      let start = from;
      while (start < to) {
        const end = Math.min(to, start + maxSlices * SLICE);
        parts.push({ from: start, to: end, slices: slicesOf(start, end), title: title ? title + "（续）" : null });
        start = end;
      }
      continue;
    }
    if (!current) current = { from, to, slices, title };
    else if (current.slices + slices > maxSlices) { close(); current = { from, to, slices, title }; }
    else { current.to = to; current.slices += slices; }
  }
  close();
  return parts;
}

function clearPlan() {
  planEl.hidden = true;
  planListEl.innerHTML = "";
  planMoreEl.hidden = true;
  planMoreEl.textContent = "";
}

function showPlan(parts, slices) {
  planEl.hidden = false;
  planSumEl.textContent = "全文 " + slices + " 片，超过上限 " + maxSlices + " 片；按标题拆成 " + parts.length + " 篇：";
  planListEl.innerHTML = "";
  parts.slice(0, MAX_PARTS_SHOWN).forEach((part, index) => {
    const row = document.createElement("div");
    row.className = "plan-row";
    const label = document.createElement("span");
    label.className = "label";
    const head = part.title || "开头";
    label.textContent = "第 " + (index + 1) + " 篇 · " + part.slices + " 片 · 起于「" + head + "」";
    const button = document.createElement("button");
    button.textContent = "导出这篇";
    button.onclick = () => {
      if (busy) return;
      exportRange(part.from, part.to, index + 1, runToken).catch((err) => fail(message(err)));
    };
    row.append(label, button);
    planListEl.append(row);
  });
  if (parts.length > MAX_PARTS_SHOWN) {
    planMoreEl.hidden = false;
    planMoreEl.textContent = "还有 " + (parts.length - MAX_PARTS_SHOWN) + " 篇未列出，同样按标题切开即可。";
  }
  setState("文档过长", true);
  setBusy(false);
  post({ op: "oversize", id: activeId, slices, parts: parts.length });
}

function buildSvg(oy, sliceCss, pageXml) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W * SCALE + '" height="' + Math.round(sliceCss * SCALE) +
    '" viewBox="0 ' + oy + " " + W + " " + sliceCss + '">' +
    '<foreignObject x="0" y="0" width="' + W + '" height="' + fullH + '">' +
    pageXml + "</foreignObject></svg>";
}

function serializePage() {
  const wrapper = document.createElement("div");
  const style = document.createElement("style");
  style.textContent = cssText;
  wrapper.append(style, pageEl.cloneNode(true));
  const xml = new XMLSerializer().serializeToString(wrapper);
  // 布局 DOM 来自 HTML，但 SVG 图片要求能按 XML 解析。
  const parsed = new DOMParser().parseFromString(xml, "application/xml");
  if (parsed.getElementsByTagName("parsererror").length) {
    throw new Error("Markdown 排版内容无法转换为 SVG XML");
  }
  return xml;
}

async function renderSliceAt(oy, sliceCss, pageXml) {
  const svg = buildSvg(oy, sliceCss, pageXml);
  const img = new Image();
  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = () => rej(new Error("foreignObject 光栅化失败"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = Math.round(sliceCss * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  // 只留 base64 本体：data: 前缀在插件侧无意义，还会让 base64 解不开
  const url = canvas.toDataURL("image/png");
  return { png: url.slice(url.indexOf(",") + 1), w: canvas.width, h: canvas.height };
}

async function sendSlice(runId, index, data) {
  const parts = Math.max(1, Math.ceil(data.png.length / CHUNK));
  for (let p = 0; p < parts; p++) {
    await postAndWait({
      op: "chunk", id: runId, index, part: p, parts,
      data: data.png.slice(p * CHUNK, (p + 1) * CHUNK),
    }, "第 " + (index + 1) + " 片的第 " + (p + 1) + "/" + parts + " 块");
  }
  await postAndWait({ op: "slice", id: runId, index, width: data.w, height: data.h, parts },
    "第 " + (index + 1) + " 片的 PNG 处理");
}

function postAndWait(request, stage) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingAck = null;
      reject(new Error("插件未确认" + stage));
    }, 30000);
    pendingAck = {
      request,
      resolve: () => { clearTimeout(timer); pendingAck = null; resolve(); },
      reject: (error) => { clearTimeout(timer); pendingAck = null; reject(error); },
    };
    try {
      post(request);
    } catch (error) {
      pendingAck.reject(error);
    }
  });
}

async function exportRange(from, to, part, token) {
  const runId = activeId;
  setBusy(true);
  resetPreview();
  pendingSaveName = (lastName || "markdown") + (part ? "-" + part : "");
  const totalDevice = (to - from) * SCALE;
  const slices = Math.max(1, Math.ceil((to - from) / SLICE));
  const pageXml = serializePage();
  setBar(0);
  await postAndWait({ op: "begin", id: runId, width: W * SCALE, height: totalDevice, slices }, "开始导出");
  hintEl.textContent = (part ? "第 " + part + " 篇 · " : "") + slices + " 片，导出 " +
    (W * SCALE) + "×" + totalDevice + " px";

  for (let i = 0; i < slices; i++) {
    if (token !== runToken) return;
    const oy = from + i * SLICE;
    const sliceCss = Math.min(SLICE, to - oy);
    const data = await renderSliceAt(oy, sliceCss, pageXml);
    if (token !== runToken) return;
    await sendSlice(runId, i, data);
    if (token !== runToken) return;
    previewSlices.push(data);
    setState((part ? "第 " + part + " 篇 · " : "") + "渲染 " + (i + 1) + " / " + slices);
    setBar(0.9 * (i + 1) / slices);
  }
  setState("拼装中…");
  setBar(0.94);
  awaitingPng = true;
  clearWait();
  waitTimer = setTimeout(() => fail("插件未返回完整的 PNG"), 30000);
  post({ op: "done", id: runId });
}

async function start(doc) {
  if (!doc || typeof doc.html !== "string" || !doc.id) return;
  resetDialog();
  const token = runToken;
  activeId = doc.id;
  lastName = typeof doc.name === "string" ? doc.name : null;
  maxSlices = doc.maxSlices || 800;
  showNotes(doc.skipped);
  setBusy(true);
  setState("排版中…");
  try {
    pageEl = buildPage(doc.html);
    replaceSkipped(doc.skipped);
    await waitImages();
    if (token !== runToken) return;
    fullH = Math.ceil(pageEl.getBoundingClientRect().height);
    if (fullH < 24) throw new Error("文档为空");
    const slices = Math.max(1, Math.ceil(fullH / SLICE));
    if (slices > maxSlices) {
      showPlan(buildPlan(fullH, maxSlices), slices);
      return;
    }
    await exportRange(0, fullH, 0, token);
  } catch (err) {
    if (token === runToken) fail(message(err));
  }
}

function showError(error) {
  runToken++;
  clearWait();
  pendingAck?.reject(new Error(error));
  setBusy(false);
  setBar(0);
  setState("失败：" + error, true);
  hintEl.textContent = "";
}

function fail(error) {
  showError(error);
  post({ op: "error", id: activeId, message: error });
}

async function finishPng() {
  const id = activeId;
  const token = runToken;
  awaitingPng = false;
  clearWait();
  try {
    setState("保存…");
    setBar(0.98);
    const text = pngParts.join("");
    pngParts = [];
    const bytes = bytesOf(text);
    const path = await openidea.saveFile({
      name: (pendingSaveName || "markdown") + ".png",
      data: bytes,
      filters: [{ name: "PNG 图片", extensions: ["png"] }],
    });
    if (token !== runToken) return;
    const slices = previewSlices;
    setBusy(false);
    if (path) {
      const images = slices.map(({ png, w, h }, index) => {
        const image = document.createElement("img");
        image.width = w;
        image.height = h;
        image.alt = "长图第 " + (index + 1) + " 段";
        image.loading = index === 0 ? "eager" : "lazy";
        image.src = "data:image/png;base64," + png;
        return image;
      });
      previewEl.replaceChildren(...images);
      previewEl.hidden = false;
      previewEl.scrollTop = 0;
      trackEl.hidden = true;
      setState("已保存");
      hintEl.textContent = "已保存到 " + path;
    } else {
      setState("已取消");
      setBar(0);
      hintEl.textContent = "";
    }
    post({ op: "saved", id, path: path || null, bytes: bytes.length });
    if (!path && planEl.hidden) openidea.dialog.close().catch(() => {});
  } catch (err) {
    if (token === runToken) fail(message(err));
  }
}

openidea.onMessage((text) => {
  let m;
  try { m = JSON.parse(text); } catch (e) { return; }
  if (m.op === "doc") {
    start(m);
  } else if (m.op === "notice") {
    resetDialog();
    activeId = null;
    showNotes([]);
    setState(m.title);
    hintEl.textContent = m.message;
  } else if (m.op === "ack") {
    const request = pendingAck?.request;
    if (request && m.id === request.id && m.step === request.op &&
        m.index === request.index && m.part === request.part) pendingAck.resolve();
  } else if (m.op === "png") {
    if (!awaitingPng || m.id !== activeId) return;
    pngParts[m.part] = m.data;
    const got = pngParts.filter(Boolean).length;
    setBar(0.94 + 0.04 * (got / Math.max(1, m.parts)));
    if (got === m.parts) finishPng();
  } else if (m.op === "error") {
    if (m.id && m.id !== activeId) return;
    showError(m.message);
  }
});

waitTimer = setTimeout(() => {
  showError("未收到 Markdown。请关闭弹窗后重试。");
}, 30000);
post({ op: "ready" });
