/* Markdown 长图 · 页面侧：排版量高 → 3x 分片光栅化 → 交给插件拼装 → 保存对话框 */
"use strict";

// 本次导出的版式宽度与倍率：Markdown 固定 360@3x；HTML 按内容自然宽度自适应
let pageW = 360;
let scale = 3;
let pageBg = "#ffffff";
const SLICE = 333;       // 每片最多 999 设备像素，限制单次 WASM 调用的编解码量
const CHUNK = 180000;    // 单条消息里 base64 的上限（字符数）
const MAX_PARTS_SHOWN = 6;
const JPEG_MAX_PIXELS = 24_000_000;
const JPEG_MAX_HEIGHT = 32767;

const stage = document.getElementById("stage");
const stateEl = document.getElementById("state");
const barEl = document.getElementById("bar");
const trackEl = document.getElementById("track");
const formatForm = document.getElementById("format-form");
const formatSubmit = formatForm.querySelector("button");
const hintEl = document.getElementById("hint");
const notesEl = document.getElementById("notes");
const planEl = document.getElementById("plan");
const planSumEl = document.getElementById("plan-sum");
const planListEl = document.getElementById("plan-list");
const planMoreEl = document.getElementById("plan-more");
const cssText = document.getElementById("docstyle").textContent;
let pageCss = cssText;

let activeId = null;
let lastName = null;
let pageEl = null;
let fullH = 0;
let maxSlices = 800;
let busy = false;
let awaitingPng = false;
let runToken = 0;
let pendingSaveName = null;
let suggestedPath = null;
let pngParts = [];
let pendingAck = null;
let incoming = null;
let pendingDocument = null;
let batch = null;
let waitTimer = null;
let photos = [];
let renderHtml = false;
const TRANSPARENT = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const BAD_TAGS = new Set(["SCRIPT", "IFRAME", "OBJECT", "EMBED", "LINK", "META", "BASE", "FORM"]);

// 发送消息给插件。
function post(msg) {
  openidea.postMessage(JSON.stringify(msg));
}

// 提取可显示的错误信息。
function message(errText) {
  return errText && errText.message ? errText.message : String(errText);
}

// 更新弹窗状态和错误样式。
function setState(text, error) {
  stateEl.textContent = text;
  stateEl.classList.toggle("err", !!error);
}

// 取消当前等待计时。
function clearWait() {
  if (waitTimer) { clearTimeout(waitTimer); waitTimer = null; }
}

// 关闭导出弹窗。
function closeDialog() {
  try {
    openidea.dialog?.close?.().catch(() => {});
  } catch (error) {
    /* 非对话框承载时没有这个 API，忽略 */
  }
}

// 更新忙碌状态并在结束时清空传输缓冲。
function setBusy(on) {
  busy = on;
  if (!on) {
    awaitingPng = false;
    pngParts = [];
  }
}

// 清理上一轮导出的状态。
function resetDialog() {
  // 使上一轮等待图片、分片确认或保存对话框的异步结果失效。
  runToken++;
  clearWait();
  pendingAck?.reject(new Error("被新的导出打断"));
  pendingDocument = null;
  batch = null;
  formatForm.hidden = true;
  setBusy(false);
  trackEl.hidden = false;
  setBar(0);
  clearPlan();
}

// 更新进度条。
function setBar(ratio) {
  barEl.style.width = Math.max(0, Math.min(1, ratio)) * 100 + "%";
}

/** 分篇导出时在扩展名前加 `-N`：`/a/doc.png` → `/a/doc-1.png`。 */
// 为分篇文件名加序号。
function addPartSuffix(name, part) {
  const dot = name.lastIndexOf(".");
  const slash = Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"));
  if (dot > slash + 1) return name.slice(0, dot) + "-" + part + name.slice(dot);
  return name + "-" + part;
}

// 将 Base64 解码为字节。
function bytesOf(base64) {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 页面侧再挡一层：插件已做白名单，这里去掉脚本、事件属性与 javascript: 链接。 */
// 清除不应进入排版文档的节点和属性。
function cleanRoot(root) {
  for (const el of root.querySelectorAll("*")) {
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
}

// 清理 Markdown 生成的 HTML。
function sanitize(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  cleanRoot(doc.body);
  return doc.body.childNodes;
}

/** 把文档里的 CSS 选择器都挂到 #doc-root 下，避免污染插件自身的 UI。 */
// 将文档样式限制在导出容器内。
function scopeCss(css, root) {
  let out = "";
  let pos = 0;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  while (pos < text.length) {
    let open = -1, semi = -1, quote = null, paren = 0;
    for (let i = pos; i < text.length; i++) {
      const ch = text[i];
      if (quote) { if (ch === quote && text[i - 1] !== "\\") quote = null; continue; }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === "(") paren++;
      else if (ch === ")") paren = Math.max(0, paren - 1);
      else if (ch === ";" && paren === 0) { semi = i; break; }
      else if (ch === "{" && paren === 0) { open = i; break; }
    }
    if (open < 0) {
      out += text.slice(pos, semi < 0 ? text.length : semi + 1);
      if (semi < 0) break;
      pos = semi + 1;
      continue;
    }
    const prelude = text.slice(pos, open).trim();
    let depth2 = 1, i = open + 1;
    quote = null;
    while (i < text.length && depth2 > 0) {
      const ch = text[i];
      if (quote) { if (ch === quote && text[i - 1] !== "\\") quote = null; }
      else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "{") depth2++;
      else if (ch === "}") depth2--;
      i++;
    }
    const body = text.slice(open + 1, i - 1);
    const at = prelude.match(/^@([a-z-]+)/i);
    if (at) {
      const name = at[1].toLowerCase();
      const nested = ["media", "supports", "layer", "container", "document", "scope"].includes(name);
      out += prelude + "{" + (nested ? scopeCss(body, root) : body) + "}";
    } else {
      const selectors = splitTopLevel(prelude).map((sel) => scopeSelector(sel.trim(), root)).join(", ");
      out += selectors + "{" + body + "}";
    }
    pos = i;
  }
  return out;
}

// 只在选择器最外层按逗号拆分。
function splitTopLevel(text) {
  const parts = [];
  let depth = 0, start = 0, quote = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) { if (ch === quote && text[i - 1] !== "\\") quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts.filter((p) => p.trim());
}

// 重写单个选择器使其匹配导出容器。
function scopeSelector(sel, root) {
  const rootType = /^(html|:root)(?![\w-])/i;
  const bodyType = /^body(?![\w-])/i;
  if (rootType.test(sel)) {
    return sel.replace(rootType, root).replace(
      /^(#doc-root[^\s>+~]*(?:\s*[>+~]\s*|\s+))body(?![\w-])/i,
      "$1export-body",
    );
  }
  return ":where(" + root + ") " + sel.replace(bodyType, "export-body");
}

// 用独立容器保留 HTML 根样式并隔离插件界面。
function buildHtmlPage(text) {
  const parsed = new DOMParser().parseFromString(text, "text/html");
  cleanRoot(parsed);
  const scoped = [];
  for (const el of Array.from(parsed.querySelectorAll("style"))) {
    scoped.push(scopeCss(el.textContent || "", "#doc-root"));
    el.remove();
  }
  pageCss = "#doc-root, #doc-root > export-body { display: block; }\n" +
    ":where(#doc-root > export-body) { margin: 8px; }\n" + scoped.join("\n");
  const root = document.createElement("div");
  root.id = "doc-root";
  const body = document.createElement("export-body");
  for (const [source, target] of [[parsed.documentElement, root], [parsed.body, body]]) {
    for (const { name, value } of Array.from(source.attributes)) {
      if (name === "class" || name === "style" || name === "lang" || name === "dir" ||
          (name === "id" && target === body)) target.setAttribute(name, value);
    }
  }
  root.style.width = pageW + "px";
  body.append(...parsed.body.childNodes);
  root.append(body);
  const wrap = document.createElement("div");
  wrap.style.cssText = "all: initial; display: flow-root;";
  const style = document.createElement("style");
  style.textContent = pageCss;
  wrap.append(style, root);
  stage.replaceChildren(wrap);
  return root;
}

/** 自适应宽度、背景色与固定定位处理（HTML 文档专用）。 */
// 调整导出宽度并记录页面底色。
function prepareHtmlLayout(root) {
  for (const el of Array.from(root.querySelectorAll("*"))) {
    const pos = getComputedStyle(el).position;
    if (pos === "fixed" || pos === "sticky") el.style.position = "static";
  }
  const natural = Math.ceil(root.scrollWidth);
  if (natural > pageW + 1) {
    pageW = Math.min(1080, natural);
    scale = Math.max(1, Math.min(3, Math.ceil(1080 / pageW)));
    root.style.width = pageW + "px";
  }
  const bg = getComputedStyle(root).backgroundColor;
  pageBg = bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent" ? bg : "#ffffff";
}

// 创建缺图占位文本。
function noteBox(text) {
  const box = document.createElement("div");
  box.className = "img-skip";
  box.textContent = text;
  return box;
}

// 用占位文本替换加载失败的图片。
function replaceBroken(img) {
  if (!img.parentNode) return;
  const alt = (img.getAttribute("alt") || "").trim();
  img.replaceWith(noteBox(alt ? "图片未显示：" + alt : "图片未显示"));
}

// 等待图片加载并解码。
async function waitImages() {
  const imgs = Array.from(pageEl.querySelectorAll("img"));
  await Promise.all(imgs.map(async (img) => {
    if (!img.complete) {
      await new Promise((res) => {
        const done = () => res(null);
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", () => { replaceBroken(img); done(); }, { once: true });
        setTimeout(done, 10000);
      });
    }
    if (!img.parentNode) return;
    if (!img.naturalWidth) { replaceBroken(img); return; }
    // load 只代表拿到数据，真正画进 SVG 前还必须解码；WebKit 上这一步常常慢半拍
    try { await img.decode(); } catch (e) { /* 失败就让后面的贴图再兜一次 */ }
  }));
}

// 将图片对齐位置换算为像素偏移。
function objectOffset(position, space) {
  if (position.endsWith("%")) return space * parseFloat(position) / 100;
  if (position.endsWith("px")) return parseFloat(position);
  return NaN;
}

// WebKit can misclip HTML <img> elements inside foreignObject. Crop the
// source into its box first and paint it as an SVG image in the same layer.
// 预裁切 HTML 图片以保留原有排版。
function rasterizeHtmlImages(page) {
  const canvas = document.createElement("canvas");
  for (const img of page.querySelectorAll("img")) {
    if (!img.naturalWidth || !img.currentSrc.startsWith("data:")) continue;
    const style = getComputedStyle(img);
    const width = img.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = img.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (width <= 0 || height <= 0) continue;
    const ratios = [width / img.naturalWidth, height / img.naturalHeight];
    const ratio = style.objectFit === "cover" ? Math.max(...ratios) :
      style.objectFit === "contain" ? Math.min(...ratios) :
      style.objectFit === "scale-down" ? Math.min(1, ...ratios) : 1;
    const fittedWidth = style.objectFit === "fill" ? width : img.naturalWidth * ratio;
    const fittedHeight = style.objectFit === "fill" ? height : img.naturalHeight * ratio;
    const [horizontal, vertical] = style.objectPosition.split(" ");
    const x = objectOffset(horizontal, width - fittedWidth);
    const y = objectOffset(vertical ?? "", height - fittedHeight);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const imageScale = Math.min(scale, 4096 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * imageScale));
    canvas.height = Math.max(1, Math.round(height * imageScale));
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    ctx.scale(canvas.width / width, canvas.height / height);
    ctx.drawImage(img, x, y, fittedWidth, fittedHeight);
    const source = canvas.toDataURL("image/png");
    if (source === "data:,") continue;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const property of ["display", "box-sizing", "width", "height", "margin", "padding", "border",
      "border-radius", "mask-image",
      "mask-size", "mask-position", "mask-repeat", "position", "top", "right", "bottom", "left",
      "z-index", "transform", "opacity", "vertical-align"]) {
      const value = style.getPropertyValue(property);
      if (value) svg.style.setProperty(property, value);
    }
    svg.setAttribute("viewBox", `0 0 ${canvas.width} ${canvas.height}`);
    svg.setAttribute("preserveAspectRatio", "none");
    if (img.alt) svg.setAttribute("aria-label", img.alt);
    const image = document.createElementNS(svg.namespaceURI, "image");
    image.setAttribute("width", String(canvas.width));
    image.setAttribute("height", String(canvas.height));
    image.setAttribute("href", source);
    svg.append(image);
    img.replaceWith(svg);
  }
}

/**
 * 图片不进 SVG：WebKit 的 foreignObject 对嵌套 <img>（尤其是巨大的 data: URL）并不可靠，
 * 布局里有位置、栅格化却是空白，表现就是「有时缺图」。这里记下每张图在版面上的位置，
 * 把 DOM 里的 src 换成 1×1 透明图（保住盒子尺寸），之后再按位置把图片贴到画布上。
 */
// 记录需要单独绘制的 Markdown 图片。
async function collectPhotos() {
  photos = [];
  const pageBox = pageEl.getBoundingClientRect();
  for (const img of Array.from(pageEl.querySelectorAll("img"))) {
    const r = img.getBoundingClientRect();
    if (!img.naturalWidth || r.width < 2 || r.height < 2) continue;
    const source = img.currentSrc || img.src;
    if (!source) continue;
    const pic = new Image();
    pic.src = source;
    try { await pic.decode(); } catch (e) { /* 下面再看 naturalWidth */ }
    if (!pic.naturalWidth) {
      await new Promise((res) => {
        pic.addEventListener("load", res, { once: true });
        pic.addEventListener("error", res, { once: true });
        if (pic.complete) res(null);
        setTimeout(res, 5000);
      });
    }
    if (!pic.naturalWidth) continue;
    photos.push({ img: pic, x: r.left - pageBox.left, y: r.top - pageBox.top, w: r.width, h: r.height });
    img.style.width = r.width + "px";
    img.style.height = r.height + "px";
    img.src = TRANSPARENT;
  }
}

// 绘制与当前分片相交的图片。
function drawPhotos(ctx, oy, sliceCss) {
  for (const p of photos) {
    const top = p.y - oy;
    if (top >= sliceCss || top + p.h <= 0) continue;
    const x = Math.round(p.x * scale);
    const y = Math.round(top * scale);
    const w = Math.round(p.w * scale);
    const h = Math.round(p.h * scale);
    ctx.drawImage(p.img, x, y, w, h);
  }
}

// 构建 Markdown 排版页面。
function buildPage(html) {
  const page = document.createElement("div");
  page.className = "page";
  page.append(...sanitize(html));
  renderContents(page);
  stage.replaceChildren(page);
  return page;
}

// 根据标题生成目录。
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

// 解码图片地址以匹配原始路径。
function decodedSource(src) {
  try {
    return decodeURIComponent(src);
  } catch {
    return src;
  }
}

// 为被跳过的图片标明原因。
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

// 在弹窗中列出跳过的资源。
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

// 收集可以分篇的标题位置。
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
// 计算超长文档的分篇范围。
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

// 清空分篇提示和选项。
function clearPlan() {
  planEl.hidden = true;
  planListEl.innerHTML = "";
  planMoreEl.hidden = true;
  planMoreEl.textContent = "";
}

// 展示分篇方案及导出入口。
function showPlan(parts, slices, format) {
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
      exportRange(part.from, part.to, index + 1, format, runToken).catch((err) => fail(message(err)));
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

// 创建整页 Markdown 的 SVG。
function buildFullSvg(pageXml) {
  // WebKit 的 SVG 图片光栅化有个硬伤：foreignObject 里凡是「定位过」的元素（position:relative /
  // absolute，或带 isolation、z-index、opacity 等堆叠上下文的），都会无视 SVG 的 viewBox 变换
  // ——带缩放时缩成 1x，带偏移时整块画回顶部，导出的长图就会「错乱」「重复」。
  // 所以不让 SVG 做任何缩放/位移：整页按 1x 做成一张 SVG 图片（width=height=版式尺寸，viewBox 同尺寸），
  // 再让 canvas 在 drawImage 时按片裁剪、缩放到 scale 倍。canvas 会把矢量重新栅格化到目标尺寸，
  // 文字仍是清晰的 3x，而且所有元素都走同一套布局坐标，不会错位。
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + pageW + '" height="' + fullH +
    '" viewBox="0 0 ' + pageW + ' ' + fullH + '">' +
    '<foreignObject x="0" y="0" width="' + pageW + '" height="' + fullH + '">' +
    pageXml + "</foreignObject></svg>";
}

// 等待 SVG 加载为可绘制的图片。
function loadSvgImage(svg) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("foreignObject 光栅化失败"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

// 创建只显示当前分片的 HTML SVG。
function buildHtmlSliceSvg(pageXml, offset, height) {
  // Clip the HTML before drawing it to canvas. The SVG itself stays at 1:1,
  // so WebKit paints photos and overlapping captions in the same pass.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pageW}" height="${height}">
    <foreignObject width="${pageW}" height="${height}">
      <div xmlns="http://www.w3.org/1999/xhtml" style="display:flow-root;overflow:hidden;height:${height}px">
        <div style="margin-top:-${offset}px">${pageXml}</div>
      </div>
    </foreignObject>
  </svg>`;
}

// 将排版节点和样式序列化为 XHTML。
function serializePage() {
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "all: initial; display: flow-root;";
  const style = document.createElement("style");
  style.textContent = pageCss;
  wrapper.append(style, pageEl.cloneNode(true));
  const xml = new XMLSerializer().serializeToString(wrapper);
  // 布局 DOM 来自 HTML，但 SVG 图片要求能按 XML 解析。
  const parsed = new DOMParser().parseFromString(xml, "application/xml");
  if (parsed.getElementsByTagName("parsererror").length) {
    throw new Error("Markdown 排版内容无法转换为 SVG XML");
  }
  return xml;
}

// 将当前分片绘制到画布。
async function renderSliceAt(pageImage, oy, sliceCss, htmlXml = null) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(pageW * scale);
  canvas.height = Math.round(sliceCss * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = pageBg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (htmlXml !== null) {
    const sliceImage = await loadSvgImage(buildHtmlSliceSvg(htmlXml, oy, sliceCss));
    ctx.drawImage(sliceImage, 0, 0, canvas.width, canvas.height);
  } else {
    ctx.drawImage(pageImage, 0, oy, pageW, sliceCss, 0, 0, canvas.width, canvas.height);
    drawPhotos(ctx, oy, sliceCss);
  }
  return canvas;
}

// 分块发送 PNG 并等待回执。
async function sendSlice(runId, index, canvas) {
  const png = canvas.toDataURL("image/png").split(",")[1];
  if (!png) throw new Error("无法编码 PNG 分片");
  const parts = Math.ceil(png.length / CHUNK);
  // 每块收到确认后再发下一块，避免宿主异步调度打乱 PNG 数据顺序。
  for (let p = 0; p < parts; p++) {
    await postAndWait({
      op: "chunk", id: runId, index, part: p, parts,
      data: png.slice(p * CHUNK, (p + 1) * CHUNK),
    }, "第 " + (index + 1) + " 片的第 " + (p + 1) + "/" + parts + " 块");
  }
  await postAndWait({ op: "slice", id: runId, index, width: canvas.width, height: canvas.height, parts },
    "第 " + (index + 1) + " 片的 PNG 处理");
}

// 按步骤校验回执，超时后结束当前分片传输。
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

// 渲染指定范围并按所选格式编码。
async function exportRange(from, to, part, format, token) {
  const runId = activeId;
  const jpeg = format === "jpeg";
  const pdf = format === "pdf";
  setBusy(true);
  trackEl.hidden = false;
  // 默认就落在「当前文件所在目录」：插件按源文件算好建议路径；分篇导出加 -N 后缀
  const pngName = suggestedPath || ((lastName || "markdown") + ".png");
  const extension = pdf ? ".pdf" : jpeg ? ".jpg" : ".png";
  const baseName = pngName.replace(/\.png$/i, extension);
  pendingSaveName = part ? addPartSuffix(baseName, part) : baseName;
  const totalDevice = Math.round((to - from) * scale);
  const idealPdfHeight = pdf
    ? pageW * (PDF_PAGE_HEIGHT - 2 * PDF_MARGIN) / (PDF_PAGE_WIDTH - 2 * PDF_MARGIN)
    : 0;
  // 允许轻微缩放，避免只剩少量内容时另起一页。
  const sliceHeight = pdf ? Math.ceil((to - from) / Math.ceil((to - from) / (idealPdfHeight * 1.04))) : SLICE;
  const slices = Math.max(1, Math.ceil((to - from) / sliceHeight));
  const pdfPages = [];
  // 三种格式共用光栅化流程。PNG 交给 WASM 流式拼接，JPEG 和 PDF 在页面编码。
  const pageXml = serializePage();
  const htmlXml = renderHtml ? pageXml : null;
  const pageImage = renderHtml ? null : await loadSvgImage(buildFullSvg(pageXml));
  if (token !== runToken) return;
  const width = Math.round(pageW * scale);
  const jpegCanvas = jpeg ? document.createElement("canvas") : null;
  let jpegContext;
  if (jpegCanvas) {
    jpegCanvas.width = width;
    jpegCanvas.height = totalDevice;
    jpegContext = jpegCanvas.getContext("2d", { alpha: false });
    if (!jpegContext) throw new Error("无法创建 JPEG 画布，请分篇导出或使用 PNG");
  }
  setBar(0);
  if (!jpeg && !pdf) await postAndWait({ op: "begin", id: runId, width, height: totalDevice, slices }, "开始导出");
  hintEl.textContent = pdf ? slices + " 页 · A4" :
    (part ? "第 " + part + " 篇 · " : "") + slices + " 片，导出 " + width + "×" + totalDevice + " px";

  for (let i = 0; i < slices; i++) {
    if (token !== runToken) return;
    const oy = from + i * sliceHeight;
    const sliceCss = Math.min(sliceHeight, to - oy);
    const canvas = await renderSliceAt(pageImage, oy, sliceCss, htmlXml);
    if (token !== runToken) return;
    if (pdf) {
      const blob = await encodeJpeg(canvas, 0.92);
      pdfPages.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
    } else if (jpegContext) {
      jpegContext.drawImage(canvas, 0, Math.round((oy - from) * scale));
    } else {
      await sendSlice(runId, i, canvas);
    }
    canvas.width = 0;
    if (token !== runToken) return;
    setState((part ? "第 " + part + " 篇 · " : "") + "渲染 " + (i + 1) + " / " + slices);
    setBar(0.9 * (i + 1) / slices);
  }
  if (pdf) {
    await saveImage(buildPdf(pdfPages), "PDF", ["pdf"]);
    return;
  }
  if (jpegCanvas) {
    setState("正在编码 JPEG…");
    const blob = await encodeJpeg(jpegCanvas, 0.88);
    jpegCanvas.width = 0;
    if (token !== runToken) return;
    await saveImage(blob, "JPEG", ["jpg", "jpeg"]);
    return;
  }
  setState("拼装中…");
  setBar(0.94);
  awaitingPng = true;
  clearWait();
  waitTimer = setTimeout(() => fail("插件未返回完整的 PNG"), 30000);
  post({ op: "done", id: runId });
}

// 将画布编码为 JPEG。
async function encodeJpeg(canvas, quality) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob || blob.type !== "image/jpeg" || !blob.size) throw new Error("无法编码图片，请分篇导出或使用 PNG");
  return blob;
}

// 显示格式选项并默认勾选 PNG。
function chooseFormat(doc) {
  if (!doc || typeof doc.html !== "string" || !doc.id) return;
  resetDialog();
  pendingDocument = doc;
  activeId = doc.id;
  showNotes(doc.skipped);
  setState("");
  hintEl.textContent = "";
  trackEl.hidden = true;
  formatForm.reset();
  formatSubmit.disabled = false;
  formatForm.hidden = false;
  formatForm.elements.namedItem("format")[0].focus();
}

formatForm.addEventListener("change", () => {
  formatSubmit.disabled = !formatForm.querySelector("input:checked");
});

formatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formats = new FormData(formatForm).getAll("format");
  if (pendingDocument && formats.length) start(pendingDocument, formats);
});

// 计算指定格式的分片上限。
function sliceLimit(format) {
  if (format !== "jpeg") return maxSlices;
  const maxHeight = Math.min(JPEG_MAX_HEIGHT, Math.floor(JPEG_MAX_PIXELS / Math.round(pageW * scale)));
  return Math.min(maxSlices, Math.floor(maxHeight / (SLICE * scale)));
}

// 从队列取出下一项，等当前保存流程结束后再执行。
async function exportNext(token) {
  const job = batch.jobs.shift();
  await exportRange(job.from, job.to, job.part, job.format, token);
}

// 排版文档并启动单次或批量导出。
async function start(doc, formats) {
  resetDialog();
  const token = runToken;
  activeId = doc.id;
  lastName = typeof doc.name === "string" ? doc.name : null;
  suggestedPath = typeof doc.suggestPath === "string" && doc.suggestPath ? doc.suggestPath : null;
  maxSlices = doc.maxSlices || 800;
  showNotes(doc.skipped);
  setBusy(true);
  // 容错：插件与页面版本不一致时 `kind` 可能丢失；整篇 HTML 文档必须走 HTML 路径。
  const isHtml = doc.kind === "html" || /^\s*<(!doctype|html)/i.test(doc.html || "");
  renderHtml = isHtml;
  setState(isHtml ? "排版中…（HTML）" : "排版中…（Markdown）");
  pageW = 360;
  scale = 3;
  pageCss = cssText;
  pageBg = "#ffffff";
  try {
    pageEl = isHtml ? buildHtmlPage(doc.html) : buildPage(doc.html);
    replaceSkipped(doc.skipped);
    await waitImages();
    if (token !== runToken) return;
    if (isHtml) {
      prepareHtmlLayout(pageEl);
      rasterizeHtmlImages(pageEl);
      if (token !== runToken) return;
    }
    photos = [];
    // HTML images are composited with captions, masks and clipping in the SVG.
    // Drawing them afterward would place them over those layers.
    if (!isHtml) await collectPhotos();
    if (token !== runToken) return;
    fullH = Math.ceil(pageEl.getBoundingClientRect().height);
    if (fullH < 24) throw new Error("文档为空");
    const slices = Math.max(1, Math.ceil(fullH / SLICE));
    if (formats.length > 1) {
      const jobs = formats.flatMap((format) => {
        const limit = sliceLimit(format);
        if (slices <= limit) return [{ format, from: 0, to: fullH, part: 0 }];
        return buildPlan(fullH, limit).map(({ from, to }, index) => ({ format, from, to, part: index + 1 }));
      });
      batch = { jobs, lastPath: null };
      await exportNext(token);
      return;
    }
    const [format] = formats;
    maxSlices = sliceLimit(format);
    if (slices > maxSlices) {
      showPlan(buildPlan(fullH, maxSlices), slices, format);
      return;
    }
    await exportRange(0, fullH, 0, format, token);
  } catch (err) {
    if (token === runToken) fail(message(err));
  }
}

// 重置导出状态并显示错误。
function showError(error) {
  runToken++;
  clearWait();
  pendingAck?.reject(new Error(error));
  setBusy(false);
  setBar(0);
  setState("失败：" + error, true);
  hintEl.textContent = batch?.lastPath ? "已保存到 " + batch.lastPath : "";
  batch = null;
}

// 在弹窗和插件侧报告失败。
function fail(error) {
  showError(error);
  post({ op: "error", id: activeId, message: error });
}

// 将收到的 PNG 数据交给保存对话框。
async function finishPng() {
  try {
    await saveImage(bytesOf(pngParts.join("")), "PNG", ["png"]);
  } catch (err) {
    fail(message(err));
  }
}

// 保存当前文件并继续处理队列。
async function saveImage(data, label, extensions) {
  const id = activeId;
  const token = runToken;
  awaitingPng = false;
  clearWait();
  try {
    setState("保存…");
    setBar(0.98);
    pngParts = [];
    const path = await openidea.saveFile({
      name: pendingSaveName,
      data,
      filters: [{ name: label === "PDF" ? "PDF" : label + " 图片", extensions }],
    });
    if (token !== runToken) return;
    if (batch) {
      // 原生保存对话框每次只能打开一个；整批结束后才定位最近保存的文件。
      if (path) batch.lastPath = path;
      if (batch.jobs.length) {
        await exportNext(token);
        return;
      }
      const lastPath = batch.lastPath;
      batch = null;
      completeSave(id, token, lastPath);
      return;
    }
    completeSave(id, token, path);
  } catch (err) {
    if (token === runToken) fail(message(err));
  }
}

// 处理取消或安排保存位置跳转。
function completeSave(id, token, path) {
  setBusy(false);
  if (path) {
    setState("已保存");
    hintEl.textContent = "已保存到 " + path;
  } else {
    setState("已取消");
    setBar(0);
    hintEl.textContent = "";
  }
  if (!path) {
    post({ op: "saved", id, path: null });
    if (planEl.hidden) closeDialog();
    return;
  }
  setBusy(true);
  setState("已保存，正在定位目录…");
  // Give the IDE's file watcher time to add the saved file to the project tree.
  setTimeout(() => {
    if (token !== runToken) return;
    waitTimer = setTimeout(() => finishLocation(path, false), 10000);
    try {
      post({ op: "saved", id, path });
    } catch {
      finishLocation(path, false);
    }
  }, 500);
}

// 收到目录定位结果后更新弹窗。
function finishLocation(path, dispatched) {
  clearWait();
  setBusy(false);
  setState("已保存");
  if (!dispatched) {
    hintEl.textContent = "无法自动定位目录。文件已保存到 " + path;
  } else if (planEl.hidden) {
    closeDialog();
  }
}

// 接收文档分块、导出回执和保存后的定位结果。
openidea.onMessage((text) => {
  let m;
  try { m = JSON.parse(text); } catch (e) { return; }
  if (m.op === "doc") {
    chooseFormat(m);
  } else if (m.op === "doc-head") {
    resetDialog();
    incoming = {
      id: m.id, kind: m.kind, name: m.name, skipped: m.skipped, maxSlices: m.maxSlices,
      suggestPath: m.suggestPath,
      parts: m.parts || 1, chunks: [],
    };
    setBusy(true);
    setState("接收文档…");
    showNotes(m.skipped);
  } else if (m.op === "doc-chunk") {
    if (incoming && m.id === incoming.id) incoming.chunks[m.part] = m.data;
  } else if (m.op === "doc-end") {
    if (incoming && m.id === incoming.id) {
      const doc = { ...incoming, html: incoming.chunks.join("") };
      incoming = null;
      chooseFormat(doc);
    }
  } else if (m.op === "save-location") {
    if (m.id === activeId && waitTimer) finishLocation(m.path, m.dispatched);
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
  showError("未收到文档。请关闭弹窗后重试。");
}, 60000);
post({ op: "ready" });
