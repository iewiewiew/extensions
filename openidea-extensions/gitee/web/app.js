const get = id => document.getElementById(id);
const tabs = {
  refs: { button:get("refs"), filter:get("ref-kind"), state:get("ref-info"), label:"分支" },
  pulls: { button: get("pulls"), filter: get("filter"), state: get("state"), label: "PR" },
  issues: { button: get("issues"), filter: get("issue-filter"), state: get("issue-state"), label: "Issue" },
};
let activeTab = "pulls";
let started = false;
let manualCheck = false;
function checkSetup() {
  if (!started) send({ op:"token-status" });
}
get("token-link").onclick = () => send({ op:"get-token" });
get("open-settings").onclick = () => {
  get("setup-status").textContent = "";
  send({ op:"open-settings" });
};
get("token-check").onclick = () => {
  manualCheck = true;
  get("setup-status").textContent = "正在检查配置…";
  checkSetup();
};
const refresh = get("refresh");
const previous = get("previous");
const next = get("next");
const repository = get("repository-select");
const moreRepositories = get("more-repositories");
const repositoryStatus = get("repository-status");
let repositoryPage = 1;
let repositoryRequestId = 0;
let repositoryTimer;
const availableRepositories = new Map();
const status = get("status");
const rows = get("rows");
let page = 1;
let loading = false;
let loadId = 0;
let loadTimer;
let repositorySyncPending = false;
let resolvingCurrentRepository = false;

const createItem = get("create-item");

let activeRepository = "";
let projectRepository = "";
let nextRequestId = 0;

const picker = get("picker");
const search = get("search");
let selectedRepository = "";
let searchTimer;
let searchPages = 0;

// 分页可能恰好在按下和松开鼠标之间返回，保留原按钮直到 click 结束。
let pressingRepository = false;
let deferredRender = false;
repository.addEventListener("pointerdown", event => {
  if (event.target.closest("button")) pressingRepository = true;
});
function finishRepositoryPress() {
  if (!pressingRepository) return;
  pressingRepository = false;
  if (deferredRender) {
    deferredRender = false;
    setTimeout(() => { if (picker.open) filterRepositories(); }, 0);
  }
}
window.addEventListener("pointerup", finishRepositoryPress);
window.addEventListener("pointercancel", finishRepositoryPress);
window.addEventListener("blur", finishRepositoryPress);

function filterRepositories() {
  clearTimeout(searchTimer);
  const needle = search.value.trim().toLowerCase();
  const matches = name => name.toLowerCase().includes(needle);
  const options = [];
  if (projectRepository && matches(projectRepository)) {
    options.push(repositoryButton(projectRepository + "（当前仓库）", ""));
  }
  const items = [...availableRepositories.values()].filter(item =>
    item.name !== projectRepository && matches(item.name));
  repository.replaceChildren(...options, ...repositoryGroups(items));
  if (moreRepositories.disabled || moreRepositories.dataset.error) return;
  const empty = !options.length && !items.length;
  repositoryStatus.textContent = empty ? (moreRepositories.hidden ? "没有匹配的仓库" : "已加载的仓库中没有匹配项") : "";
  if (empty && needle && searchPages > 0 && !moreRepositories.hidden) {
    searchTimer = setTimeout(() => {
      if (!picker.open) return;
      searchPages--;
      loadRepositories();
    }, 300);
  }
}

function repositoryButton(label, value) {
  const button = document.createElement("button");
  button.textContent = label;
  button.setAttribute("aria-current", String(value === selectedRepository));
  button.onclick = () => {
    picker.close();
    if (selectedRepository === value && activeRepository && !loading && currentPage && !currentPage.error) return;
    selectedRepository = value;
    showRepository(value || projectRepository);
    rows.replaceChildren();
    // 手动切换优先于尚未返回的列表请求。
    loading = false;
    load(1);
  };
  return button;
}

function showRepository(name) {
  get("pick-label").textContent = get("pick").title = name || "选择仓库";
  get("pick").setAttribute("aria-label", name ? "切换仓库 " + name : "选择仓库");
}

get("pick").onclick = () => {
  if (!repositoryRequestId) loadRepositories();
  search.value = "";
  searchPages = 0;
  filterRepositories();
  repository.scrollTop = 0;
  picker.showModal();
  search.focus();
};
search.oninput = () => {
  searchPages = 4;
  filterRepositories();
  repository.scrollTop = 0;
};
search.onkeydown = event => {
  if (event.isComposing) return;
  const first = repository.querySelector("button");
  if (event.key === "ArrowDown" || event.key === "Enter") event.preventDefault();
  if (event.key === "ArrowDown") first?.focus();
  if (event.key === "Enter") first?.click();
};
picker.onclose = () => {
  clearTimeout(searchTimer);
  finishRepositoryPress();
};
get("cancel-pick").onclick = () => picker.close();
get("reset").onclick = () => {
  if (activeTab !== "refs") {
    tabs[activeTab].filter.value = tabs[activeTab].state.value = "all";
    saveFilter();
  }
  query.value = tabs[activeTab].query = "";
  load(1);
};

// 统一序列化并发送页面消息。
function send(message) {
  openidea.postMessage(JSON.stringify(message));
}

// 加载当前标签页；需要时清除旧仓库选择并跟随当前项目。
function load(requestedPage, useCurrentRepository = false, scanning = false) {
  if (loading) return;
  if (!scanning) remainingPages = 0;
  get("sync-bar").hidden = true;
  get("sync-status").hidden = true;
  menu.hidden = true;
  status.classList.add("busy");
  if (useCurrentRepository) {
    selectedRepository = "";
    rows.replaceChildren();
  }
  loading = true;
  get("reset").hidden = true;
  createItem.disabled = refresh.disabled = previous.disabled = next.disabled = true;
  status.textContent = scanning ? `正在搜索第 ${requestedPage} 页…` : `正在加载 ${tabs[activeTab].label}…`;
  clearTimeout(loadTimer);
  loadId = ++nextRequestId;
  loadTimer = setTimeout(() => {
    loading = false;
    loadId = 0;
    refresh.disabled = false;
    status.classList.remove("busy");
    status.textContent = "加载超时，请刷新或重新选择仓库。";
    currentPage = null;
    rows.replaceChildren();
  }, 60000);
  send({
    op: "load", requestId:loadId,
    repositoryPage:availableRepositories.get(selectedRepository)?.page,
    tab: activeTab,
    state: tabs[activeTab].state.value || "all",
    filter: tabs[activeTab].filter.value,
    page: requestedPage,
    repository: selectedRepository,
  });
}

// 聚焦面板时重新检测当前仓库，仓库不变则不刷新列表。
function synchronizeCurrentRepository() {
  if (!preview.hidden || document.querySelector("dialog[open]")) return;
  if (loading) {
    repositorySyncPending = true;
    return;
  }
  if (resolvingCurrentRepository) return;
  resolvingCurrentRepository = true;
  send({ op: "current-repository" });
}

// 分页加载个人与协作/组织仓库。
function loadRepositories() {
  moreRepositories.disabled = true;
  repositoryStatus.textContent = "正在加载授权仓库…";
  clearTimeout(repositoryTimer);
  repositoryRequestId = ++nextRequestId;
  const request = { op:"repositories", page:repositoryPage, requestId:repositoryRequestId };
  repositoryTimer = setTimeout(() => {
    renderRepositories({ ...request, error: "加载授权仓库超时。" });
  }, 35000); // 两路 V5 查询都可能需要一次鉴权重试。
  send(request);
}

// 合并新一页仓库并刷新分组，保留当前选择和搜索条件。
function renderRepositories(result) {
  if (result.requestId !== repositoryRequestId || result.page !== repositoryPage) return;
  clearTimeout(repositoryTimer);
  repositoryStatus.textContent = result.error || "";
  moreRepositories.hidden = !result.next && !result.error;
  moreRepositories.disabled = false;
  moreRepositories.textContent = result.error ? "重试" : "更多仓库";
  moreRepositories.dataset.error = result.error || "";
  if (result.error) return;
  if (result.page === 1) availableRepositories.clear();
  for (const item of result.repositories) {
    if (availableRepositories.has(item.name)) continue;
    availableRepositories.set(item.name, {...item, page:result.page});
  }
  repositoryPage = result.page + 1;
  if (picker.open) {
    if (pressingRepository) deferredRender = true;
    else filterRepositories();
  }
}

function repositoryTime(item) {
  const time = Date.parse(item.updatedAt || "");
  return Number.isNaN(time) ? 0 : time;
}

function compareRepositories(a, b) {
  return repositoryTime(b) - repositoryTime(a) || a.name.localeCompare(b.name);
}

// 按个人命名空间或组织分组，组内按更新时间降序排列。
function repositoryGroups(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.group || item.name.split("/")[0];
    if (!groups.has(key)) groups.set(key, { key, personal: false, repositories: [] });
    const group = groups.get(key);
    group.personal = group.personal || item.personal;
    group.repositories.push(item);
  }
  const ordered = Array.from(groups.values());
  for (const group of ordered) group.repositories.sort(compareRepositories);
  ordered.sort((a, b) => Number(b.personal) - Number(a.personal)
    || compareRepositories(a.repositories[0], b.repositories[0])
    || a.key.localeCompare(b.key));
  return ordered.flatMap(group => {
    const heading = document.createElement("h3");
    heading.textContent = group.personal ? `个人仓库（${group.key}）` : group.key;
    return [heading, ...group.repositories.map(item => repositoryButton(item.name, item.name))];
  });
}

function saveFilter() {
  send({ op:"save-filter", tab:activeTab, filter:tabs[activeTab].filter.value });
}

const updatedFormatter = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
  hourCycle: "h23",
});

function formatUpdated(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : updatedFormatter.format(date);
}

const query = get("query");
const menu = get("menu");
const stateLabels = { open:"开启中", merged:"已合并", closed:"已关闭", progressing:"进行中", rejected:"已拒绝" };
let currentPage;
let remainingPages = 0;

function renderMatches() {
  if (loading || !currentPage) return;
  const { filter, state, label } = tabs[activeTab];
  const needle = query.value.trim().toLowerCase();
  const matches = currentPage.rows.filter(item => {
    if (activeTab === "refs") return item.name.toLowerCase().includes(needle);
    if (needle.startsWith("#")) return "#" + item.number?.toLowerCase() === needle;
    return [item.number, item.title, item.author].some(value => String(value ?? "").toLowerCase().includes(needle));
  });
  if (activeTab === "refs") renderRefs(matches);
  else rows.replaceChildren(...matches.map(renderRow));
  status.classList.remove("busy");
  const paged = page > 1 || currentPage.next;
  status.textContent = currentPage.error || (matches.length ? "" :
    (paged ? "本页没有匹配的 " : "暂无匹配的 ") + label);
  if (needle && paged && !currentPage.error) {
    status.classList.add("busy");
    const hint = !matches.length && currentPage.next ? "下一页继续查找" : "回车从首页查找";
    status.textContent = `本页匹配 ${matches.length} 条 · ${hint}`;
  }
  get("reset").hidden = !!currentPage.error || !!matches.length ||
    (!needle && (activeTab === "refs" || filter.value === "all" && state.value === "all"));
  if (!matches.length && currentPage.next && remainingPages && !currentPage.error) {
    remainingPages--;
    load(page + 1, false, true);
  } else {
    remainingPages = 0;
  }
}

query.oninput = () => {
  tabs[activeTab].query = query.value;
  remainingPages = 0;
  renderMatches();
};
query.onkeydown = event => {
  if (event.key === "Enter" && !event.isComposing && !loading && query.value.trim()) {
    remainingPages = 4;
    load(1, false, true);
  }
};

function appendTime(parent, value) {
  const updated = formatUpdated(value);
  if (!updated) return;
  const time = document.createElement("time");
  time.dateTime = value;
  time.title = updated;
  time.textContent = relativeTime(value);
  parent.append(time);
}

function relativeTime(value) {
  const seconds = Math.floor((Date.now() - Date.parse(value)) / 1000);
  if (seconds < 0 || seconds >= 604800) return formatUpdated(value).slice(0, 10);
  if (seconds < 60) return "刚刚";
  if (seconds < 3600) return Math.floor(seconds / 60) + " 分钟前";
  if (seconds < 86400) return Math.floor(seconds / 3600) + " 小时前";
  return Math.floor(seconds / 86400) + " 天前";
}
setInterval(() => {
  for (const time of document.querySelectorAll("time")) time.textContent = relativeTime(time.dateTime);
}, 60000);

// WebKit 点击按钮时焦点可能先变为空，不能在 focusout 时抢先移除点击目标。
function dismissOutsideMenu(event) {
  if (!menu.hidden && !menu.contains(event.target)) menu.hidden = true;
}
document.addEventListener("pointerdown", dismissOutsideMenu);
document.addEventListener("focusin", dismissOutsideMenu);
window.addEventListener("blur", () => menu.hidden = true);
document.addEventListener("keydown", event => {
  if (event.key === "Escape") menu.hidden = true;
});
get("content").onscroll = () => menu.hidden = true;

function showMenu(pr, x, y) {
  if (loading) return;
  menu.replaceChildren();
  function action(label, perform, disabled = false) {
    const button = document.createElement("button");
    button.textContent = label;
    button.disabled = disabled;
    button.onclick = () => {
      menu.hidden = true;
      perform();
    };
    menu.append(button);
  }
  if (activeTab === "refs") {
    referenceActions(pr, action);
  } else {
    action("在 Gitee 打开 ↗", () => send({ op:"open", number:pr.number }));
    action("编辑", () => showEditor(activeTab === "issues" ? "issue-edit" : "pr-edit", pr.number));
  }
  menu.hidden = false;
  menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth - 6)) + "px";
  menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight - 6)) + "px";
  menu.firstChild.focus({ preventScroll:true });
}

function itemMeta(pr, includeNumber = false) {
  const detail = document.createElement("span");
  detail.className = "detail meta";
  const badge = document.createElement("span");
  badge.className = "badge " + pr.state;
  badge.textContent = stateLabels[pr.state] || pr.state;
  detail.append(badge);
  for (const text of [includeNumber && pr.number && "#" + pr.number, pr.author]) {
    if (!text) continue;
    const field = document.createElement("span");
    field.textContent = text;
    detail.append(field);
  }
  appendTime(detail, pr.updated);
  return detail;
}

function renderRow(pr) {
  const row = document.createElement(pr.number === null ? "div" : "button");
  row.className = "row";
  const title = document.createElement("span");
  title.className = "headline";
  title.textContent = pr.title;
  row.append(title, itemMeta(pr, true));
  if (pr.number === null) return row;
  row.onclick = () => {
    if (loading) return;
    if (activeTab === "pulls") showPull(pr, row);
    else send({ op:"open", number:pr.number });
  };
  const item = document.createElement("article");
  item.className = "item";
  const actions = get("row-actions").content.cloneNode(true);
  const link = actions.querySelector(".open-link");
  const edit = actions.querySelector(".edit-item");
  link.setAttribute("aria-label", "在 Gitee 打开 #" + pr.number);
  edit.setAttribute("aria-label", "编辑 #" + pr.number);
  link.onclick = () => { if (!loading) send({ op:"open", number:pr.number }); };
  edit.onclick = () => showEditor(activeTab === "issues" ? "issue-edit" : "pr-edit", pr.number);
  item.oncontextmenu = event => {
    event.preventDefault();
    showMenu(pr, event.clientX, event.clientY);
  };
  item.append(row, actions);
  return item;
}

// 统一分发后端响应，并在加载完成后处理待定的仓库同步。
openidea.onMessage((text) => {
  const result = JSON.parse(text);
  if (result.op === "open-settings") {
    get("setup-status").textContent = result.error || "";
    return;
  }
  if (result.op === "token-status") {
    if (started) return;
    if (!result.configured) {
      get("setup").hidden = false;
      if (manualCheck) {
        manualCheck = false;
        get("setup-status").textContent = "尚未检测到私人令牌，请确认已保存。";
      }
      return;
    }
    for (const [name, tab] of Object.entries(tabs)) {
      const saved = result.filters?.[name];
      if (Array.from(tab.filter.options).some(option => option.value === saved)) tab.filter.value = saved;
    }
    started = true;
    get("setup").hidden = true;
    get("list").hidden = false;
    load(1, true);
    checkNotices();
    return;
  }
  if (result.op === "choices" || result.op === "commit-title") return receiveChoices(result);
  if (result.op === "notifications") return receiveNotices(result);
  if (result.op === "preview" || result.op === "files") return handlePreview(result);
  if (result.op === "detail" || result.op === "mutate") {
    handleEditorResponse(result);
    return;
  }
  if (result.op === "repositories") {
    renderRepositories(result);
    return;
  }
  if (result.op === "current-repository") {
    resolvingCurrentRepository = false;
    repositorySyncPending = false;
    if ((result.defaultTarget || "") !== projectRepository) {
      projectRepository = result.defaultTarget || "";
      if (!selectedRepository) {
        if (loading) repositorySyncPending = true;
        else load(1, true);
        return;
      }
    }
    if (!loading && activeTab === "refs" && currentPage &&
        (currentPage.currentBranch !== result.currentBranch || currentPage.canUseGit !== result.canUseGit)) {
      menu.hidden = true;
      get("sync-status").hidden = true;
      currentPage.canUseGit = result.canUseGit;
      currentPage.currentBranch = result.currentBranch;
      updateRefControls(currentPage);
      renderMatches();
    }
    return;
  }
  if (result.op !== "load" || result.requestId !== loadId) return;
  clearTimeout(loadTimer);
  loadId = 0;
  loading = false;
  const { filter, state } = tabs[activeTab];
  if (result.tab !== activeTab || result.filter !== filter.value || (result.state || "all") !== (state.value || "all") || selectedRepository !== result.selection) {
    load(1);
    return;
  }
  page = result.page;
  activeRepository = result.target;
  showRepository(activeRepository);
  createItem.disabled = !activeRepository;
  if (activeTab === "refs") updateRefControls(result);
  projectRepository = result.defaultTarget || "";
  if (result.expiredSelection) {
    selectedRepository = "";
    repositoryPage = 1;
    availableRepositories.clear();
    repositoryRequestId = 0;
  }
  if (!repositoryRequestId) loadRepositories();
  refresh.disabled = false;
  previous.disabled = page <= 1;
  next.disabled = !result.next;
  get("content").scrollTop = 0;
  get("page").textContent = "第 " + page + " 页";
  document.querySelector("footer").hidden = page === 1 && !result.next;
  currentPage = result;
  renderMatches();
  if (repositorySyncPending) {
    repositorySyncPending = false;
    synchronizeCurrentRepository();
  }
});

for (const [name, tab] of Object.entries(tabs)) {
  tab.button.addEventListener("click", () => {
    if (name === activeTab) return;
    activeTab = name;
    query.value = tab.query || "";
    query.placeholder = name === "refs" ? "搜索分支或标签名称" : "搜索标题、编号或作者";
    query.setAttribute("aria-label", query.placeholder);
    createItem.title = "新建 " + tab.label;
    createItem.setAttribute("aria-label", createItem.title);
    for (const [key, entry] of Object.entries(tabs)) {
      entry.button.setAttribute("aria-current", String(key === activeTab));
      entry.state.hidden = entry.filter.hidden = key !== activeTab;
    }
    rows.setAttribute("aria-label", `${tab.label} 列表`);
    rows.replaceChildren();
    load(1);
  });
  tab.state.addEventListener("change", () => load(1));
  tab.filter.addEventListener("change", () => {
    if (name === "refs") {
      tab.label = tab.filter.value === "tags" ? "标签" : "分支";
      query.value = tab.query = "";
      rows.setAttribute("aria-label", tab.label + "列表");
    } else saveFilter();
    load(1);
  });
}
refresh.addEventListener("click", () => load(page));
previous.addEventListener("click", () => load(page - 1));
next.addEventListener("click", () => {
  const scanning = !!query.value.trim();
  remainingPages = scanning ? 4 : 0;
  load(page + 1, false, scanning);
});
moreRepositories.addEventListener("click", loadRepositories);
window.addEventListener("focus", () => {
  if (started) synchronizeCurrentRepository();
  else checkSetup();
});

window.addEventListener("DOMContentLoaded", checkSetup, { once:true });
