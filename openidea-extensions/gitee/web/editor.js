const editor = get("editor");
const editorForm = get("editor-form");
const editorTitle = get("editor-title");
const editorTarget = get("editor-target");
const editorFields = get("editor-fields");
const editorError = get("editor-error");
const editorSave = get("editor-save");
const editorClose = get("editor-close");
let editSession;
const itemFields = [["title", "标题"], ["body", "描述"]];
const descriptions = {
  pull: ["Pull 拉取", [["name","当前分支"]]],
  push: ["Push 推送", [["name","当前分支"]]],
  "pr-create": ["新建 PR", [["head", "源分支"], ["base", "目标分支"], ["title", "标题"], ["body", "描述"]]],
  "pr-edit": ["编辑 PR", itemFields],
  "issue-create": ["新建 Issue", itemFields],
  "issue-edit": ["编辑 Issue", itemFields],
  "branch-create": ["新建分支", [["name", "新分支名"], ["source", "远端来源分支或提交 SHA"]]],
  "branch-delete": ["删除远端分支", [["name", "分支名"], ["confirmation", "再次输入分支名以确认"]]],
  "tag-create": ["新建远端标签", [["name", "新标签名"], ["source", "本地分支、提交 SHA 或 HEAD"]]],
  "tag-delete": ["删除远端标签", [["name", "标签名"], ["confirmation", "再次输入标签名以确认"]]],
};

// 同步表单的加载、提交和可编辑状态。
function editorBusy(busy) {
  editSession.busy = busy;
  editorSave.disabled = busy || !editSession.ready;
  editorClose.disabled = busy && editSession.ready;
  for (const input of editorFields.querySelectorAll("input, textarea, select, button")) input.disabled = busy;
}

// 根据操作类型生成创建、编辑或删除表单。
function showEditor(operation, number, ref = {}) {
  if (loading || !activeRepository || editor.open) return;
  const [title, fields] = descriptions[operation];
  const choices = operation === "pr-create" || (operation === "branch-create" && !ref.tag);
  editSession = { operation, number, ref, target: activeRepository, branches:new Map(),
    ready: !choices && number === undefined };
  editorTitle.textContent = number ? `${title} #${number}` : title;
  editorTarget.textContent = activeRepository;
  const sync = operation === "pull" || operation === "push";
  get("editor-hint").textContent = operation === "pull"
    ? "从此仓库的同名远端分支拉取，仅允许快进，不自动合并或变基。"
    : operation === "push" ? "推送本地提交到此仓库的同名分支。远端不存在时将创建，不强制覆盖。" : "";
  editorError.textContent = "";
  const deleting = operation.endsWith("-delete");
  editorSave.classList.toggle("danger", deleting);
  editorSave.textContent = deleting ? "确认删除" : sync || operation.endsWith("-create") ? title : "保存";
  editorFields.replaceChildren(...fields.map(([name, text]) => {
    const label = document.createElement("label");
    const input = document.createElement(name === "body" ? "textarea" :
      ["head","base"].includes(name) ? "select" : "input");
    if ((deleting || sync) && name === "name") {
      input.value = ref.name;
      input.readOnly = true;
    }
    if (operation === "branch-create" && name === "source") {
      input.value = ref.tag ? ref.sha || ref.name : ref.name || "";
      input.readOnly = !!ref.tag;
      if (ref.tag) text = "来源标签 · " + ref.name;
      else input.setAttribute("list", "branch-list");
    }
    input.name = name;
    input.required = name !== "body";
    if (name === "body") input.rows = 5;
    label.append(text, input);
    return label;
  }));
  if (operation === "pr-create") {
    const refreshBranches = document.createElement("button");
    refreshBranches.type = "button";
    refreshBranches.textContent = "刷新分支";
    refreshBranches.onclick = () => {
      editSession.ref = {name:editorForm.elements.head.value};
      editSession.savedBase = editorForm.elements.base.value;
      editSession.branches.clear();
      loadChoices(1);
    };
    editorFields.append(refreshBranches);
  }
  if (operation === "branch-create") {
    const sources = document.createElement("datalist");
    sources.id = "branch-list";
    const follow = document.createElement("label");
    follow.className = "follow";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "follow";
    follow.append(box, "创建后打开新建 PR 表单");
    editorFields.append(sources, follow);
  }
  if (choices) {
    const more = document.createElement("button");
    more.type = "button";
    more.hidden = true;
    more.textContent = "加载更多分支";
    more.onclick = () => loadChoices(editSession.next);
    editSession.more = more;
    editorFields.append(more);
  }
  editorBusy(!editSession.ready);
  editor.showModal();
  if (choices) loadChoices(1);
  else if (!editSession.ready) {
    editorError.textContent = "正在加载详情…";
    sendEditor("detail");
  }
}

// 为表单请求绑定仓库、操作和请求编号。
function sendEditor(op, data) {
  editSession.requestId = ++nextRequestId;
  send({ op, data, operation: editSession.operation, target: editSession.target,
    number: editSession.number, requestId: editSession.requestId });
}

// 回填详情或处理写入结果，成功后刷新当前列表。
function handleEditorResponse(result) {
  if (!editor.open || result.requestId !== editSession?.requestId) return;
  if (result.op === "detail" && !result.error) {
    editorForm.elements.title.value = result.data.title;
    editorForm.elements.body.value = result.data.body;
    editSession.ready = true;
  }
  editorBusy(false);
  editorError.textContent = result.error || "";
  if (result.op === "mutate" && !result.error) {
    const {operation, submitted, ref} = editSession;
    editor.close();
    if (operation === "pull" || operation === "push") {
      load(page);
      const status = get("sync-status");
      status.textContent = submitted.name + (operation === "pull" ? " 拉取成功" : " 推送成功");
      status.hidden = false;
      return;
    }
    if (operation === "branch-create") {
      const name = submitted.name.trim();
      const origin = editSession.branches.get(submitted.source);
      if (!ref.tag && origin) origins.set(activeRepository + ":" + name, origin);
      else origins.delete(activeRepository + ":" + name);

      get("ref-kind").value = "branches";
      tabs.refs.label = "分支";
      query.value = tabs.refs.query = name;
      if (submitted.follow) showEditor("pr-create", undefined, {name, fresh:true});
      remainingPages = 4;
      load(1, false, true);
      return;
    }
    if (operation === "branch-delete") origins.delete(activeRepository + ":" + submitted.name);
    if (operation === "pr-create" || operation === "issue-create") {
      // 新条目可能不符合之前的筛选。只切换当前视图，保留用户保存的偏好。
      const pr = operation === "pr-create";
      const tab = pr ? tabs.pulls : tabs.issues;
      tab.filter.value = pr ? "authored" : "created";
      tab.state.value = "open";
      tab.query = query.value = "";
      if (activeTab === "refs") {
        tab.button.click();
        return;
      }
    }
    load(1);
  }
}

createItem.onclick = () => {
  if (activeTab === "refs") showEditor(isTags() ? "tag-create" : "branch-create");
  else showEditor(activeTab === "issues" ? "issue-create" : "pr-create");
};
editorClose.addEventListener("click", () => editor.close());
editor.addEventListener("cancel", (event) => {
  if (editSession.busy && editSession.ready) event.preventDefault();
});
editorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!editSession.ready || editSession.busy) return;
  const data = Object.fromEntries(new FormData(editorForm));
  if (editSession.operation.endsWith("-delete") && data.confirmation !== data.name) {
    editorError.textContent = "两次输入的名称必须一致。";
    return;
  }
  const {operation, branches} = editSession;
  if (operation === "branch-create" && branches.has(data.name.trim())) {
    editorError.textContent = "分支已存在，请更换名称。";
    return;
  }
  if (operation === "pr-create") {
    const head = branches.get(data.head);
    if (data.head === data.base || (head?.sha && head.sha === branches.get(data.base)?.sha)) {
      editorError.textContent = "两个分支没有提交差异，请先推送改动或更换分支。";
      return;
    }
  }
  editSession.submitted = data;
  editorBusy(true);
  editorError.textContent = "正在提交…";
  sendEditor("mutate", data);
});

function loadChoices(page) {
  editSession.ready = false;
  editorBusy(true);
  editorError.textContent = "正在加载远端分支…";
  editSession.requestId = ++nextRequestId;
  send({op:"choices", target:editSession.target, requestId:editSession.requestId, page});
}

function suggestTitle() {
  const session = editSession;
  const { head, title, base } = editorForm.elements;
  const ref = session.branches.get(head.value);
  editorError.textContent = "";
  session.titleId = null;
  if (!ref) return;
  if (ref.sha && ref.sha === session.branches.get(base.value)?.sha) {
    editorError.textContent = "两个分支指向相同提交，请先推送改动或更换分支。";
  }
  if (session.customTitle) return;
  title.value = ref.message || "";
  if (!title.value && /^[a-f0-9]{40,64}$/i.test(ref.sha)) {
    session.titleId = ++nextRequestId;
    send({op:"commit-title", target:session.target, requestId:session.titleId, sha:ref.sha});
  }
}

function receiveChoices({op, requestId, data, error}) {
  const session = editSession;
  if (!editor.open || !session) return;
  const fields = editorForm.elements;
  if (op === "commit-title") {
    if (session.titleId === requestId && !session.customTitle && !error) fields.title.value = data.message;
    return;
  }
  if (session.requestId !== requestId) return;
  if (error) {
    editorError.textContent = error;
    session.more.hidden = session.more.disabled = false;
    session.more.textContent = "重试加载分支";
    session.next ||= 1;
    editorClose.disabled = false;
    return;
  }
  const {ref, branches} = session;
  const first = data.page === 1;
  const isPR = session.operation === "pr-create";
  if (first) {
    if (data.defaultBranch) branches.set(data.defaultBranch, {name:data.defaultBranch});
    if (ref.name) branches.set(ref.name, ref);
    const origin = origins.get(session.target + ":" + ref.name);
    if (origin) branches.set(origin.name, origin);
  }
  for (const branch of data.rows) branches.set(branch.name, branch);
  session.next = data.page + 1;
  session.more.hidden = !data.next;
  session.more.textContent = "加载更多分支";
  session.ready = true;
  editorBusy(false);
  editorError.textContent = "";
  const names = [...branches.keys()];
  if (!isPR) {
    get("branch-list").replaceChildren(...names.map(name => new Option(name,name)));
    if (first && !fields.source.value) fields.source.value = data.defaultBranch;
    return;
  }
  for (const select of [fields.head, fields.base]) {
    const previous = select.value;
    select.replaceChildren(new Option("选择分支",""), ...names.map(name => new Option(name,name)));
    select.value = previous;
  }
  if (first) {
    fields.head.value = ref.name || "";
    const origin = origins.get(session.target + ":" + ref.name);
    const base = session.savedBase || origin?.name || data.defaultBranch;
    fields.base.value = base === ref.name ? "" : base;
    fields.title.oninput = () => { session.customTitle = true; };
    fields.head.onchange = fields.base.onchange = suggestTitle;
  }
  suggestTitle();
  if (first) {
    get("editor-hint").textContent = ref.fresh ? "分支已创建。推送改动后点击「刷新分支」，再创建 PR。" : "";
    if (ref.fresh) editorError.textContent = "";
  }
}
