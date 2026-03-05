// 账号通知独立于仓库和 PR/Issue 的筛选及分页。
const inbox = get("inbox");
const bell = get("bell");
const noticeStatus = get("notice-status");
let checking = false;
let lastCheck = 0;
let unreadPage;
let noticePage = 1;
const period = get("notice-period");
const scope = get("notice-scope");

function selectNotices(page) {
  noticePage = page;
  unreadPage = null;
  get("notice-count").hidden = true;
  get("notice-pages").hidden = true;
  get("notices").replaceChildren();
  noticeStatus.dataset.mode = "loading";
  checkNotices();
}
period.onchange = scope.onchange = () => selectNotices(1);
get("notice-prev").onclick = () => selectNotices(noticePage - 1);
get("notice-next").onclick = () => selectNotices(noticePage + 1);

function checkNotices(action = "list", id) {
  if (!started || checking) return;
  checking = true;
  period.disabled = scope.disabled = get("notice-refresh").disabled = true;
  get("notice-pages").inert = true;
  get("notices").inert = true;
  if (action === "list") {
    lastCheck = Date.now();
    if (!unreadPage) noticeStatus.textContent = "正在加载通知…";
  }
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  send({ op:"notifications", action, id, since, quiet:get("quiet").checked,
    history:period.value === "history", related:scope.value === "related", page:noticePage });
}

function noticeDate(item) {
  return Number.isFinite(Date.parse(item.created)) ? item.created : item.updated;
}

function newestFirst(a, b) {
  const timestamp = item => Date.parse(noticeDate(item)) || 0;
  return timestamp(b) - timestamp(a) || b.id.length - a.id.length || b.id.localeCompare(a.id);
}

function noticeRow(item) {
  const row = document.createElement("article");
  const source = document.createElement("div");
  source.className = "source";
  const repo = document.createElement("span");
  repo.title = repo.textContent = item.repo || "Gitee";
  source.append(repo);
  const date = noticeDate(item);
  appendTime(source, date);
  const time = source.querySelector("time");
  if (time) {
    const created = date === item.created;
    time.title = (created ? "创建于 " : "更新于 ") + time.title;
    if (!created) time.dataset.updated = "true";
  }
  const title = document.createElement("button");
  title.textContent = item.title || item.content || item.kind || "Gitee 通知";
  title.className = "subject";
  title.title = [title.textContent, item.title && item.content, "在 Gitee 打开"].filter(Boolean).join("\n");
  title.onclick = () => checkNotices("open", item.id);
  const meta = document.createElement("div");
  meta.className = "detail";
  const info = document.createElement("span");
  info.textContent = [item.actor, item.kind]
    .filter(Boolean).join(" · ");
  info.title = info.textContent;
  const read = document.createElement("button");
  read.textContent = "标为已读";
  read.onclick = () => checkNotices("read", item.id);
  meta.append(info, read);
  row.append(source, title, meta);
  return row;
}

function receiveNotices({ data, error }) {
  checking = false;
  period.disabled = scope.disabled = get("notice-refresh").disabled = false;
  get("notice-pages").inert = false;
  get("notices").inert = false;
  if (error) {
    noticeStatus.dataset.mode = "error";
    noticeStatus.textContent = error;
    bell.title = error;
    get("unread").hidden = false;
    get("unread").textContent = "!";
    get("notice-count").hidden = true;
    return;
  }
  if (!data) return;
  if (data.read) {
    selectNotices(unreadPage.items.length === 1 ? Math.max(1, noticePage - 1) : noticePage);
    return;
  }
  data.items.sort(newestFirst);
  unreadPage = data;
  const { count, badge } = data;
  const items = data.items.slice(0, 20);
  get("unread").hidden = !badge;
  get("unread").textContent = badge > 99 ? "99+" : badge;
  bell.title = `近 30 天未读通知 · ${badge}`;
  bell.setAttribute("aria-label", bell.title);
  get("notice-count").hidden = !count;
  get("notice-count").textContent = count > 999 ? "999+" : count;
  const pages = Math.max(1, Math.ceil(count / 20));
  get("notice-pages").hidden = pages === 1 && noticePage === 1;
  get("notice-page").textContent = `${noticePage} / ${pages}`;
  get("notice-prev").disabled = noticePage <= 1;
  get("notice-next").disabled = noticePage >= pages;
  const empty = period.value === "history" ? "暂无更早的未读通知" : "近 30 天暂无未读通知";
  noticeStatus.dataset.mode = count ? "list" : "empty";
  noticeStatus.textContent = !count ? empty :
    !items.length ? "未读计数与列表不一致，请刷新或前往 Gitee 核对。" :
    "";
  get("notices").replaceChildren(...items.map(noticeRow));
  get("notices").scrollTop = 0;
}

bell.onclick = () => {
  inbox.showModal();
  if (!checking) {
    period.value = "recent";
    scope.value = "all";
    selectNotices(1);
  }
};
get("notice-close").onclick = () => inbox.close();
get("notice-refresh").onclick = () => checkNotices();
function pollNotices() {
  if (checking || Date.now() - lastCheck < 300000) return;
  if (inbox.open) checkNotices();
  else {
    period.value = "recent";
    scope.value = "all";
    selectNotices(1);
  }
}
window.addEventListener("focus", pollNotices);
setInterval(pollNotices, 300000);
