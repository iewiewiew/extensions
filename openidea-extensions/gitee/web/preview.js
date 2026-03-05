const preview = get("preview");
const changes = get("changes");
let selectedPR;
// 打开 PR 预览，并保留返回列表时的滚动位置。
function showPull(pr, row) {
  selectedPR = { number: pr.number, target: activeRepository, requestId: ++nextRequestId };
  const scroll = get("content").scrollTop;
  get("list").hidden = true;
  preview.hidden = false;
  preview.scrollTop = 0;
  get("back").focus();
  get("back").onclick = () => {
    selectedPR = null;
    preview.hidden = true;
    get("list").hidden = false;
    row.focus({ preventScroll: true });
    get("content").scrollTop = scroll;
  };
  get("browser").onclick = () => send({ op: "open", number: pr.number });
  document.querySelector("#summary h2").textContent = `#${pr.number} ${pr.title}`;
  get("summary-meta").replaceChildren(itemMeta(pr));
  get("description").textContent = "正在加载详情…";
  document.querySelector("#files h3").textContent = "变更文件";
  changes.textContent = "正在加载文件…";
  send({ op: "preview", ...selectedPR });
}
preview.onkeydown = event => {
  if (event.key === "Escape") get("back").click();
};

// 按需展开单个文件的 Diff，避免一次性渲染全部内容。
function renderFile(file) {
  const entry = document.createElement("details");
  const title = document.createElement("summary");
  title.textContent = [file.name || "未知路径", file.status,
    file.additions != null ? "+" + file.additions : "",
    file.deletions != null ? "−" + file.deletions : ""].filter(Boolean).join("  ");
  entry.append(title);
  entry.addEventListener("toggle", () => {
    if (!entry.open || entry.childElementCount > 1) return;
    const code = document.createElement("pre");
    for (const line of file.patch.split("\n")) {
      const span = document.createElement("span");
      span.className = line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "";
      span.textContent = line || " ";
      code.append(span);
    }
    entry.append(code);
    if (!file.patch || file.truncated) entry.append("预览不完整，请在 Gitee 查看。");
  });
  return entry;
}

// 处理 PR 详情与文件响应，忽略已经过期的请求。
function handlePreview({ op, requestId, data, error }) {
  if (!selectedPR || requestId !== selectedPR.requestId) return;
  if (op === "preview") {
    const description = get("description");
    description.textContent = error || data.body || "暂无描述";
    if (!error) {
      const branch = document.createElement("div");
      branch.className = "detail";
      branch.textContent = [data.head && data.base && data.head + " → " + data.base,
        data.sha.slice(0, 8)].filter(Boolean).join(" · ");
      description.prepend(branch);
      selectedPR.changed = data.changed;
    }
    const { number, target } = selectedPR;
    send({ op: "files", requestId, number, target });
    return;
  }
  if (error) {
    changes.textContent = error;
    return;
  }
  document.querySelector("#files h3").textContent = "变更文件 · " + data.length;
  changes.replaceChildren(...data.map(renderFile));
  if (selectedPR.changed > data.length) changes.append("仅显示部分文件，请在 Gitee 查看全部。");
  else if (!data.length) changes.textContent = "未返回变更文件";
}
