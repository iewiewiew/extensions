const isTags = () => tabs.refs.filter.value === "tags";
const origins = new Map();

function updateRefControls(result) {
  const tags = isTags();
  const current = result.canUseGit && result.currentBranch;
  get("sync-bar").hidden = tags || !current;
  const label = get("local-branch");
  label.textContent = label.title = current ? "当前分支 · " + current : "";
  createItem.disabled = !result.target || (tags && !result.canUseGit);
  createItem.title = tags && !result.canUseGit ? "创建标签需匹配本地 Git 远端" : "新建" + tabs.refs.label;
  createItem.setAttribute("aria-label", createItem.title);
  const info = get("ref-info");
  info.textContent = info.title = tags || !result.defaultBranch ? "" : "默认 · " + result.defaultBranch;
}

function renderRefs(matches) {
  const local = item => !isTags() && item.name === currentPage.currentBranch;
  const primary = item => !isTags() && item.name === currentPage.defaultBranch;
  matches.sort((a,b) => Number(local(b)) - Number(local(a)) || Number(primary(b)) - Number(primary(a)) ||
    (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0));
  rows.replaceChildren(...matches.map(item => {
    const row = document.createElement("button");
    row.className = "ref-row";
    const title = document.createElement("span");
    title.className = "headline";
    title.textContent = item.name;
    const meta = document.createElement("span");
    meta.className = "detail meta";
    if (local(item) || primary(item) || item.protected) {
      const badge = document.createElement("strong");
      badge.textContent = [local(item) && "当前分支", primary(item) && "默认", item.protected && "受保护"].filter(Boolean).join(" · ");
      meta.append(badge);
    }
    if (item.sha) meta.append(item.sha.slice(0,8));
    appendTime(meta, item.updated);
    row.append(title, meta);
    if (item.message) {
      const subject = document.createElement("span");
      subject.className = "detail";
      subject.textContent = item.message;
      row.append(subject);
    }
    row.onclick = () => {
      const rect = row.getBoundingClientRect();
      showMenu(item, rect.right, rect.bottom);
    };
    row.oncontextmenu = event => {
      event.preventDefault();
      showMenu(item, event.clientX, event.clientY);
    };
    return row;
  }));
}

function referenceActions(item, action) {
  const tag = isTags();
  action(tag ? "从此标签新建分支…" : "从此分支新建分支…",
    () => showEditor("branch-create", undefined, { ...item, tag }));
  if (!tag) action("新建 PR…", () => showEditor("pr-create", undefined, item));
  if (!tag && item.name === currentPage.currentBranch && currentPage.canUseGit) {
    action("↓ Pull 拉取…", () => syncBranch("pull"));
    action("↑ Push 推送…", () => syncBranch("push"));
  }
  const blocked = !tag && (item.protected || item.name === currentPage.defaultBranch);
  action(blocked ? "默认或受保护分支不可删除" : !currentPage.canUseGit ? "删除需匹配本地远端" :
    tag ? "删除远端标签…" : "删除远端分支…",
    () => showEditor(tag ? "tag-delete" : "branch-delete", undefined, item),
    blocked || !currentPage.canUseGit);
}

function syncBranch(operation) {
  if (activeTab !== "refs" || isTags() || !currentPage?.canUseGit || !currentPage.currentBranch) return;
  showEditor(operation, undefined, {name:currentPage.currentBranch});
}
get("pull").onclick = () => syncBranch("pull");
get("push").onclick = () => syncBranch("push");
