window.__ModuleLoader__.load({
  id: 'dsh-gitee',
  factory(require) {
    const { createElement: h, Fragment, useEffect, useRef, useState } = require('react');
    const id = 'dsh-gitee/workbench';
    const groups = { review: '待我评审', testing: '待我测试', created: '我创建的 Issue' };
    const css = `
      .dsh-gitee {
        --g-line:var(--dsw-alias-border-l3,color-mix(in srgb,currentColor 14%,transparent));
        --g-sub:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 68%,transparent));
        --g-hover:var(--dsw-alias-surface-overlay1,color-mix(in srgb,currentColor 6%,transparent));
        --g-active:var(--dsw-alias-surface-overlay2,color-mix(in srgb,currentColor 11%,transparent));
        box-sizing:border-box; height:100%; min-height:0; overflow:auto; scrollbar-gutter:stable;
        padding:calc(28px + var(--dsh-frame-top-clearance,0px)) clamp(20px,4vw,48px) 44px;
        background:var(--dsw-alias-bg-base,Canvas); color:var(--dsw-alias-label-primary,CanvasText);
        font-size:14px; line-height:1.55;
      }
      .dsh-gitee-inner { max-width:960px; margin-inline:auto; }
      .dsh-gitee-head { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:20px; }
      .dsh-gitee h1 { display:flex; align-items:center; gap:9px; margin:0; font-size:20px; line-height:28px; font-weight:500; }
      .dsh-gitee h2 { margin:22px 0 9px; font-size:14px; line-height:20px; font-weight:600; }
      .dsh-gitee-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
      .dsh-gitee-toolbar label { display:flex; align-items:center; gap:7px; max-width:100%; color:var(--g-sub); font-size:13px; }
      .dsh-gitee button,.dsh-gitee select,.dsh-gitee-action {
        display:inline-flex; align-items:center; justify-content:center; gap:5px; box-sizing:border-box;
        min-height:32px; padding:4px 11px; border:1px solid var(--g-line); border-radius:8px;
        background:transparent; color:inherit; font:inherit; font-size:13px;
      }
      .dsh-gitee button,.dsh-gitee summary,.dsh-gitee select { cursor:pointer; }
      .dsh-gitee button:hover,.dsh-gitee-action:hover { background:var(--g-hover); }
      .dsh-gitee button:disabled { opacity:.45; cursor:default; background:transparent; }
      .dsh-gitee :is(button,select,a,summary):focus-visible { outline:2px solid var(--dsw-alias-state-business-primary,#4169e1); outline-offset:2px; }
      .dsh-gitee nav { gap:4px; margin-bottom:16px; padding-bottom:8px; border-bottom:1px solid var(--g-line); }
      .dsh-gitee nav button { min-width:50px; border-color:transparent; }
      .dsh-gitee nav button[aria-pressed=true] { background:var(--g-active); font-weight:600; }
      /* 仓库子页用分段控件：与顶部一级导航的灰胶囊拉开层级，选中态是“浮起的卡片”。 */
      .gt-repository { container-type:inline-size; }
      .gt-repo-head { gap:12px; margin-bottom:16px; }
      .gt-repo-head .dsh-gitee-multi { min-width:0; max-width:min(42%,420px); }
      .gt-repo-head .dsh-gitee-multi>button { max-width:100%; font-size:14px; font-weight:600; }
      .gt-repo-name,.gt-ref-name { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
      .gt-repo-tools,.gt-create-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
      .gt-repo-tools { margin-left:auto; gap:2px; }
      .gt-repo-tools :is(a.dsh-gitee-action,button) { padding-inline:8px; border:0; color:var(--g-sub); }
      .gt-repo-tools a:hover { background:var(--g-hover); }
      .gt-code-tools { gap:10px; position:relative; }
      .gt-code-tools .dsh-gitee-refselect { margin-right:auto; min-width:0; max-width:45%; }
      .gt-code-tools .dsh-gitee-refselect>button { max-width:100%; gap:8px; }
      .gt-code-tools .dsh-gitee-refselect svg { flex:none; }
      .gt-code-tools form { flex:1 0 100%; box-sizing:border-box; min-width:0; margin:2px 0; }
      .dsh-gitee-create-fields { display:grid; gap:10px; }
      .gt-pr-dialog {
        box-sizing:border-box; width:min(488px,calc(100vw - 32px)); max-height:calc(100dvh - 48px);
        margin:auto; padding:0; overflow:auto; border:1px solid var(--g-line); border-radius:14px;
        background:var(--dsw-alias-bg-base,Canvas); color:inherit; box-shadow:0 16px 56px rgb(0 0 0 / 18%);
      }
      .gt-pr-dialog::backdrop { background:rgb(12 18 28 / 32%); }
      .gt-pr-dialog form.dsh-gitee-create { margin:0; padding:18px; gap:9px; border:0; overflow-wrap:anywhere; }
      .gt-pr-dialog .gt-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 12px; }
      .gt-pr-dialog .gt-fields>label { gap:3px; min-width:0; font-size:12px; }
      .gt-pr-dialog .gt-fields :is(input,textarea,select) { min-width:0; width:100%; box-sizing:border-box; color:var(--dsw-alias-label-primary,CanvasText); }
      .gt-pr-dialog textarea { resize:vertical; line-height:1.45; }
      .gt-pr-dialog .gt-fields>.gt-wide { grid-column:1/-1; }
      .gt-pr-dialog .gt-name { grid-column:1/-1; display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:end; gap:8px; }
      .gt-pr-dialog .gt-name label { min-width:0; gap:3px; font-size:12px; }
      .gt-pr-dialog [role=status]:empty { display:none; }
      .gt-pr-dialog form>.dsh-gitee-toolbar:last-child { justify-content:flex-end; padding-top:10px; border-top:1px solid var(--g-line); }
      .gt-pr-dialog button[type=submit] { background:var(--g-hover); font-weight:600; }
      .gt-pr-dialog button[type=submit]:hover { background:var(--g-active); }
      @media(max-width:420px) { .gt-pr-dialog .gt-fields { grid-template-columns:minmax(0,1fr); } }
      .gt-copy { position:relative; }
      .gt-copy-panel { position:absolute; z-index:35; right:0; top:calc(100% + 5px); width:152px; padding:4px;
        background:var(--dsw-alias-bg-base,Canvas); border:1px solid var(--g-line); border-radius:10px; box-shadow:0 6px 18px #0002; }
      .gt-copy-panel button { width:100%; justify-content:flex-start; border:0; }
      @container (max-width:680px) {
        .gt-repo-head { gap:8px; margin-bottom:12px; }
        .gt-repo-head .dsh-gitee-seg { order:3; }
        .gt-repo-head .dsh-gitee-multi { max-width:100%; }
        .gt-code-tools .dsh-gitee-refselect { max-width:calc(100% - 96px); }
        .gt-create-actions { flex-basis:100%; }
        .gt-code-tools .gt-copy { position:static; }
        .gt-code-tools .gt-copy-panel { top:38px; }
        .gt-code-tools .dsh-gitee-refselect-panel,.gt-repo-head .dsh-gitee-multi-panel {
          box-sizing:border-box; min-width:min(100cqi,280px); max-width:100cqi;
        }
      }
      .dsh-gitee-seg {
        display:inline-flex; align-items:center; gap:2px; padding:2px;
        border:1px solid var(--g-line); border-radius:10px; background:var(--g-hover);
      }
      .dsh-gitee-seg button {
        min-height:28px; padding:2px 16px; border:0; border-radius:8px;
        background:transparent; color:var(--g-sub); font-weight:400;
      }
      .dsh-gitee-seg button:hover { background:var(--g-active); color:inherit; }
      .dsh-gitee-seg button[aria-pressed=true] {
        background:var(--dsw-alias-bg-base,Canvas); color:var(--dsw-alias-label-primary,CanvasText);
        font-weight:600; box-shadow:0 1px 2px rgb(0 0 0 / 10%);
      }
      .dsh-gitee-subactions { justify-content:flex-end; display:flex; align-items:center; gap:8px; margin-left:auto; }
      /* 可搜索的多选仓库下拉：设置页不再铺满整个仓库列表。 */
      .dsh-gitee-multi { position:relative; display:inline-block; max-width:100%; }
      .dsh-gitee-multi-panel {
        position:absolute; z-index:40; top:calc(100% + 6px); left:0; display:grid; gap:8px;
        min-width:280px; max-width:min(80vw,420px); padding:10px;
        border:1px solid var(--g-line); border-radius:10px;
        background:var(--dsw-alias-bg-base,Canvas); box-shadow:0 8px 24px rgb(0 0 0 / 12%);
      }
      .dsh-gitee-multi-panel input[type=search] { width:100%; min-width:0; }
      .dsh-gitee-multi-options { display:grid; gap:2px; max-height:260px; overflow:auto; }
      .dsh-gitee-multi-option { display:flex; align-items:center; gap:8px; padding:5px 6px; border-radius:6px; font-size:13px; cursor:pointer; }
      .dsh-gitee-multi-option:hover { background:var(--g-hover); }
      .dsh-gitee-multi-option span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .dsh-gitee-multi-footer { display:flex; justify-content:space-between; }
      /* 代码页版本下拉：固定高度、超出滚动。 */
      .dsh-gitee-refselect { position:relative; display:inline-block; max-width:100%; }
      .dsh-gitee-refselect-panel {
        position:absolute; z-index:40; top:calc(100% + 6px); left:0;
        min-width:240px; max-width:min(70vw,360px); max-height:280px; overflow-y:auto;
        padding:6px; border:1px solid var(--g-line); border-radius:10px;
        background:var(--dsw-alias-bg-base,Canvas); box-shadow:0 8px 24px rgb(0 0 0 / 12%);
      }
      .dsh-gitee-refselect-group { padding:4px 8px; color:var(--g-sub); font-size:12px; }
      .dsh-gitee-refselect-item {
        display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%;
        border:0; border-radius:6px; padding:5px 8px; text-align:left;
      }
      .dsh-gitee-refselect-item[aria-current=true] { background:var(--g-active); font-weight:600; }
      .dsh-gitee select { min-width:0; max-width:min(60vw,480px); color:var(--dsw-alias-label-primary,CanvasText); }
      .dsh-gitee input[type=search] {
        box-sizing:border-box; min-height:32px; min-width:min(60vw,260px); padding:4px 11px;
        border:1px solid var(--g-line); border-radius:8px; background:transparent;
        color:inherit; font:inherit; font-size:13px;
      }
      .dsh-gitee input[type=search]::placeholder { color:var(--g-sub); }
      .dsh-gitee input[type=search]:focus-visible { outline:2px solid var(--dsw-alias-state-business-primary,#4169e1); outline-offset:1px; }
      .dsh-gitee input[type=search]::-webkit-search-cancel-button { cursor:pointer; }
      .dsh-gitee a { color:inherit; }
      .dsh-gitee a.dsh-gitee-action { text-decoration:none; }
      .dsh-gitee-meta { color:var(--g-sub); font-size:12px; overflow-wrap:anywhere; }
      .dsh-gitee-list { list-style:none; padding:0; margin:12px 0; border:1px solid var(--g-line); border-radius:10px; }
      .dsh-gitee-list li+li { border-top:1px solid var(--g-line); }
      .dsh-gitee .gt-entry { width:100%; justify-content:flex-start; border:0; border-radius:0; padding:9px 14px; gap:10px; text-align:left; overflow-wrap:anywhere; }
      .gt-entry svg { flex:none; color:var(--g-sub); }
      .gt-entry small { margin-left:auto; color:var(--g-sub); white-space:nowrap; font-size:12px; }
      .gt-panel { margin:12px 0; border:1px solid var(--g-line); border-radius:10px; overflow:hidden; }
      .gt-panel>header { padding:9px 14px; background:var(--g-hover); font-size:13px; font-weight:500; overflow-wrap:anywhere; }
      .gt-panel>.dsh-gitee-md { padding:clamp(14px,2.4vw,26px); font-size:14px; line-height:1.75; }
      .gt-panel>.dsh-gitee-md>:first-child { margin-top:0; }
      .gt-panel>.dsh-gitee-md>:last-child { margin-bottom:0; }
      .gt-panel .dsh-gitee-md :is(h1,h2,h3,h4,h5,h6) { display:block; font-weight:600; margin:1.35em 0 .6em; line-height:1.4; }
      .gt-panel .dsh-gitee-md h1 { font-size:1.65em; }
      .gt-panel .dsh-gitee-md h2 { font-size:1.35em; }
      .gt-panel .dsh-gitee-md h3 { font-size:1.15em; }
      .gt-panel .dsh-gitee-md :is(h4,h5,h6) { font-size:1em; }
      .dsh-gitee-md-table { overflow-x:auto; margin:14px 0; border:1px solid var(--g-line); border-radius:8px; }
      .dsh-gitee-md table { width:100%; border-collapse:collapse; font-size:.96em; line-height:1.65; }
      .dsh-gitee-md :is(th,td) { padding:8px 13px; vertical-align:top; min-width:5em; overflow-wrap:anywhere; }
      .dsh-gitee-md th { background:var(--g-hover); font-weight:600; white-space:nowrap; }
      .dsh-gitee-md td { border-top:1px solid var(--g-line); }
      .dsh-gitee-md :is(th,td)+:is(th,td) { border-left:1px solid var(--g-line); }
      .dsh-gitee-md tbody tr:nth-child(even) { background:color-mix(in srgb,currentColor 2%,transparent); }
      .dsh-gitee-md tbody tr:hover { background:var(--g-hover); }
      .gt-panel pre.gt-source { margin:0; padding:12px; overflow:auto; max-height:65vh; font:13px/1.65 Menlo,monospace; white-space:pre; counter-reset:line; }
      .gt-source>div:before { counter-increment:line; content:counter(line); display:inline-block; width:4ch; text-align:right; margin-right:18px; color:var(--g-sub); user-select:none; }
      .gt-crumb { flex:1; gap:2px; min-width:140px; overflow-wrap:anywhere; }
      .gt-crumb button { border:none; padding:2px 6px; color:inherit; }
      .dsh-gitee-list .dsh-gitee-row {
        display:grid; grid-template-columns:max-content minmax(0,1fr) auto; align-items:center; gap:10px;
        box-sizing:border-box; width:100%; min-height:48px; padding:8px 12px; border:0; border-radius:8px;
        text-align:left; text-decoration:none; font-size:13px;
      }
      .dsh-gitee-row:hover { background:var(--g-hover); }
      .dsh-gitee-number { font-family:ui-monospace,monospace; font-size:11px; color:var(--g-sub); }
      .dsh-gitee-row-main { display:grid; min-width:0; gap:2px; }
      .dsh-gitee-row-title { overflow-wrap:anywhere; font-weight:500; }
      .dsh-gitee-row-end { display:flex; align-items:center; gap:9px; color:var(--g-sub); font-size:11px; white-space:nowrap; }
      .dsh-gitee-status { padding:1px 6px; border-radius:5px; background:var(--g-hover); }
      .dsh-gitee-status[data-state=open] { color:var(--dsw-alias-state-success-primary,#1a7f37); }
      .dsh-gitee-status[data-state=merged] { color:#8250df; }
      .dsh-gitee-status[data-state=progressing] { color:var(--dsw-alias-state-warning-primary,#9a6700); }
      .dsh-gitee-status[data-state=closed] { color:var(--g-sub); }
      .dsh-gitee-status[data-state=rejected] { color:var(--dsw-alias-state-error-primary,#c71d23); }
      .dsh-gitee-empty { color:var(--g-sub); font-size:13px; margin:12px 0; padding:12px; border-radius:8px; background:var(--g-hover); }
      .dsh-gitee-pager { justify-content:flex-end; margin-top:12px; }
      .dsh-gitee pre { overflow:auto; margin:8px 0 0; padding:12px; border-radius:8px; background:var(--g-hover); font-size:12px; }
      .dsh-gitee-text { white-space:pre-wrap; overflow-wrap:anywhere; }
      .dsh-gitee details { padding:8px 10px; margin:6px 0; border:1px solid var(--g-line); border-radius:8px; }
      .dsh-gitee-split { display:flex; align-items:center; gap:6px; padding-right:8px; }
      .dsh-gitee-split .dsh-gitee-row { flex:1; min-width:0; }
      .dsh-gitee-split .dsh-gitee-mini { white-space:nowrap; }
      .dsh-gitee-mini { min-height:26px !important; padding:2px 9px !important; font-size:12px !important; flex:none; }
      .dsh-gitee-md { overflow-wrap:anywhere; font-size:13px; }
      .dsh-gitee-md p { margin:8px 0; }
      .dsh-gitee-md h1,.dsh-gitee-md h2,.dsh-gitee-md h3,.dsh-gitee-md h4 { margin:14px 0 6px; line-height:1.4; }
      .dsh-gitee-md h1 { font-size:17px; } .dsh-gitee-md h2 { font-size:16px; }
      .dsh-gitee-md h3 { font-size:14px; } .dsh-gitee-md h4 { font-size:13px; }
      .dsh-gitee-md ul,.dsh-gitee-md ol { margin:8px 0; padding-left:22px; }
      .dsh-gitee-md li { margin:3px 0; }
      .dsh-gitee-md code { background:var(--g-hover); padding:1px 5px; border-radius:4px; font-size:12px; font-family:ui-monospace,monospace; }
      .dsh-gitee .dsh-gitee-md pre { margin:12px 0; background:var(--g-hover); border-radius:8px; padding:12px 16px; overflow:auto; white-space:pre; }
      .dsh-gitee-md pre code { background:transparent; padding:0; }
      .dsh-gitee-md blockquote { margin:8px 0; padding:2px 12px; border-left:3px solid var(--g-line); color:var(--g-sub); }
      .dsh-gitee-md hr { border:0; border-top:1px solid var(--g-line); margin:14px 0; }
      .dsh-gitee-md a { color:var(--dsw-alias-state-business-primary,#4169e1); }
      .dsh-gitee-create { display:grid; gap:10px; margin:14px 0; padding:14px; border:1px solid var(--g-line); border-radius:10px; }
      .dsh-gitee-create h2 { margin:0; }
      .dsh-gitee-create label { display:grid; gap:5px; font-size:13px; color:var(--g-sub); }
      .dsh-gitee-create textarea,.dsh-gitee-create input,.dsh-gitee-create select { min-height:32px; padding:4px 10px; border:1px solid var(--g-line); border-radius:8px; background:transparent; color:inherit; font:inherit; font-size:13px; }
      @media(max-width:650px) { .dsh-gitee-row-end time { display:none; } }
    `;

    // 模块级缓存：面板重挂载、切页签都先展示上次的数据，后台再刷新，不再白屏等待。
    // ------------------------------------------------------------ 缓存与请求
    const queryCache = new Map();
    const QUERY_TTL = 30_000;
    const MAX_QUERY_ENTRIES = 50;

    function rememberQuery(key, value) {
      queryCache.delete(key);
      queryCache.set(key, { at: Date.now(), value });
      while (queryCache.size > MAX_QUERY_ENTRIES) queryCache.delete(queryCache.keys().next().value);
    }

    // ------------------------------------------------------------ 筛选记忆
    // localStorage 持久化（重开应用也保留），不可用时退化为模块内存（重开面板仍保留）。
    // 只记筛选条件，不记页码：数据变化后旧页码可能是空的。
    const filterStore = (() => {
      const KEY = 'dsh-gitee:filters';
      let data = {};
      try { data = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}'); } catch { data = {}; }
      return {
        get: key => data[key],
        set(key, value) {
          data[key] = value;
          try { globalThis.localStorage?.setItem(KEY, JSON.stringify(data)); } catch { /* 隐私模式下仅保留内存 */ }
        },
      };
    })();

    // 旧版 repos 没有账号信息，也可能来自自动选择。只记录用户主动做出的选择。
    function useRepoSelection(account, view) {
      const key = account ? `repos:${account.toLowerCase()}:${view}` : null;
      const [choice, setChoice] = useState(null);
      const saved = key && filterStore.get(key);
      const repos = choice?.key === key ? choice.repos : Array.isArray(saved) ? saved : [];
      return [repos, values => {
        if (key) filterStore.set(key, values);
        setChoice({ key, repos: values });
      }];
    }

    function useQuery(params, refresh, cache = true) {
      const previousRefresh = useRef(refresh);
      const key = params === null ? null : params;
      const [state, setState] = useState(() => {
        const hit = cache && key !== null ? queryCache.get(key) : null;
        return hit ? { key, value: hit.value } : {};
      });
      useEffect(() => {
        const force = previousRefresh.current !== refresh;
        previousRefresh.current = refresh;
        if (key === null) return;
        const hit = cache && queryCache.get(key);
        if (hit) setState({ key, value: hit.value });
        if (hit && Date.now() - hit.at < QUERY_TTL && !force && !hit.value.warnings?.length) return;
        const controller = new AbortController();
        async function load() {
          try {
            const suffix = force ? `${params ? '&' : ''}fresh=1` : '';
            const response = await fetch(`./api/dsh-gitee/workbench?${params}${suffix}`, { signal: controller.signal });
            const value = await response.json().catch(() => null);
            if (!response.ok) throw new Error(value?.error ?? `工作台请求失败（HTTP ${response.status}）。`);
            if (!value) throw new Error('工作台返回了无法识别的响应。');
            if (controller.signal.aborted) return;
            if (cache) rememberQuery(key, value);
            if (!controller.signal.aborted) setState({ key, value });
          } catch (error) {
            if (!controller.signal.aborted) {
              // 刷新失败不清空已有内容：旧数据 + 一条错误提示，比整块白屏有用。
              setState(previous => ({ key, error: error.message, value: previous.key === key ? previous.value : hit?.value }));
            }
          }
        }
        load();
        return () => controller.abort();
      }, [key, params, refresh, cache]);
      if (state.key === key) return state;
      const hit = cache && key !== null ? queryCache.get(key) : null;
      return hit ? { key, value: hit.value } : {};
    }

    function External({ url, children, className }) {
      return h('a', { href: url, target: '_blank', rel: 'noreferrer', className }, children);
    }

    // ------------------------------------------------------------ Markdown
    // 全部走 React 文本节点，不用 dangerouslySetInnerHTML，PR 描述里的 HTML 只会以文本出现。
    const INLINE = /(!?\[[^\]]*\]\([^)\s]*\)|`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|_[^_\n]+_)/g;

    function mdInline(text) {
      const nodes = [];
      let last = 0;
      let match;
      INLINE.lastIndex = 0;
      while ((match = INLINE.exec(text)) !== null) {
        if (match.index > last) nodes.push(text.slice(last, match.index));
        const token = match[0];
        const key = `i${match.index}`;
        const link = /^(!?)\[([^\]]*)\]\(([^)\s]*)\)$/.exec(token);
        if (link) {
          const [, bang, label, url] = link;
          nodes.push(/^https?:\/\//i.test(url)
            ? h(External, { key, url }, bang ? `🖼 ${label || url}` : (label || url))
            : (label || token));
        } else if (token.startsWith('`')) {
          nodes.push(h('code', { key }, token.slice(1, -1)));
        } else if (token.startsWith('**') || token.startsWith('__')) {
          nodes.push(h('strong', { key }, token.slice(2, -2)));
        } else if (token.startsWith('~~')) {
          nodes.push(h('del', { key }, token.slice(2, -2)));
        } else {
          nodes.push(h('em', { key }, token.slice(1, -1)));
        }
        last = match.index + token.length;
      }
      if (last < text.length) nodes.push(text.slice(last));
      return nodes;
    }

    function tableCells(line) {
      const cells = [];
      let cell = '';
      // 保留行内代码里的竖线，转义的竖线按普通字符显示。
      const row = line.trim().replace(/^\|/, '');
      let ended = false;
      for (let i = 0; i < row.length; i++) {
        ended = false;
        if (row[i] === '\\' && row[i + 1] === '|') {
          cell += row[++i];
        } else if (row[i] === '`') {
          const end = row.indexOf('`', i + 1);
          if (end < 0) cell += row[i];
          else { cell += row.slice(i, end + 1); i = end; }
        } else if (row[i] === '|') {
          cells.push(cell.trim());
          cell = '';
          ended = true;
        } else cell += row[i];
      }
      if (!ended) cells.push(cell.trim());
      return cells;
    }

    function tableHeader(lines, i) {
      const divider = lines[i + 1];
      if (!divider?.includes('|') || !lines[i].includes('|') || !/^[\s|:-]+$/.test(divider)) return null;
      const marks = tableCells(divider);
      if (!marks.length || !marks.every(mark => /^:?-+:?$/.test(mark))) return null;
      const names = tableCells(lines[i]);
      if (names.length !== marks.length) return null;
      return names.map((name, j) => ({
        name, style: { textAlign: marks[j].endsWith(':') ? marks[j].startsWith(':') ? 'center' : 'right' : 'left' },
      }));
    }

    function Markdown({ text }) {
      const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
      const blocks = [];
      let index = 0;
      const special = line => /^\s*(```|#{1,6}\s|>|[-*+]\s|\d+[.)]\s|(---+|\*\*\*+)\s*$)/.test(line);
      while (index < lines.length) {
        const line = lines[index];
        const key = `b${index}`;
        if (!line.trim()) { index += 1; continue; }
        if (/^\s*```/.test(line)) {
          const body = [];
          index += 1;
          while (index < lines.length && !/^\s*```/.test(lines[index])) body.push(lines[index++]);
          index += 1;
          blocks.push(h('pre', { key }, h('code', null, body.join('\n'))));
          continue;
        }
        const heading = /^\s*(#{1,6})\s+(.*)$/.exec(line);
        if (heading) {
          const level = heading[1].length;
          blocks.push(h(`h${level}`, { key }, mdInline(heading[2])));
          index += 1;
          continue;
        }
        if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { blocks.push(h('hr', { key })); index += 1; continue; }
        if (/^\s*>/.test(line)) {
          const body = [];
          while (index < lines.length && /^\s*>/.test(lines[index])) body.push(lines[index++].replace(/^\s*>\s?/, ''));
          blocks.push(h('blockquote', { key }, h(Markdown, { text: body.join('\n') })));
          continue;
        }
        if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
          const ordered = /^\s*\d/.test(line);
          const items = [];
          while (index < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[index])) {
            items.push(h('li', { key: `l${index}` }, mdInline(lines[index].replace(/^\s*([-*+]|\d+[.)])\s+/, ''))));
            index += 1;
          }
          blocks.push(h(ordered ? 'ol' : 'ul', { key }, items));
          continue;
        }
        const columns = tableHeader(lines, index);
        if (columns) {
          index += 2;
          const rows = [];
          while (index < lines.length && lines[index].includes('|') && !special(lines[index])) {
            const cells = tableCells(lines[index++]);
            rows.push(h('tr', { key: index }, columns.map(({ style }, j) =>
              h('td', { key: j, style }, mdInline(cells[j] ?? '')))));
          }
          blocks.push(h('div', { key, className: 'dsh-gitee-md-table' },
            h('table', null,
              h('thead', null, h('tr', null, columns.map(({ name, style }, j) =>
                h('th', { key: j, scope: 'col', style }, mdInline(name))))),
              h('tbody', null, rows))));
          continue;
        }
        const body = [];
        while (index < lines.length && lines[index].trim() && !special(lines[index])
          && !tableHeader(lines, index)) body.push(lines[index++]);
        // 没匹配到任何块规则时保证循环一定前进，避免畸形输入卡死渲染。
        if (!body.length) body.push(lines[index++]);
        blocks.push(h('p', { key }, body.map((row, i) => h(Fragment, { key: i }, mdInline(row), i < body.length - 1 ? h('br') : null))));
      }
      return h('div', { className: 'dsh-gitee-md' }, blocks);
    }

    /** 宿主侧唯一的写入口：令牌、仓库都走这条 POST，客户端不接触任何本地文件。 */
    async function sendJson(body) {
      const response = await fetch('./api/dsh-gitee/workbench', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const value = await response.json().catch(() => null);
      if (!response.ok) throw new Error(value?.error ?? `请求失败（HTTP ${response.status}）。`);
      if (!body.action.startsWith('case.')) queryCache.clear();
      return value;
    }

    // ------------------------------------------------------------ 通用行渲染与详情
    function ItemList({ rows, onPull, onCases, showRepo = true, pullLink = false }) {
      const states = { open: '开启', closed: '已关闭', merged: '已合并', progressing: '进行中', rejected: '已拒绝' };
      if (!rows.length) return h('p', { className: 'dsh-gitee-empty' }, '当前没有匹配的条目。');
      return h('ul', { className: 'dsh-gitee-list' }, rows.map(item => {
        const external = pullLink || item.kind !== 'pull';
        const content = [
          h('span', { className: 'dsh-gitee-number', key: 'number' },
            item.kind === 'notification' ? (item.typeLabel ?? '通知') : `#${item.number}`),
          h('span', { className: 'dsh-gitee-row-main', key: 'main' },
            h('span', { className: 'dsh-gitee-row-title' }, item.title),
            (showRepo || item.author) ? h('span', { className: 'dsh-gitee-meta' },
              [showRepo ? item.repo : null, item.author ? `@${item.author}` : null].filter(Boolean).join(' · ')) : null),
          h('span', { className: 'dsh-gitee-row-end', key: 'end' },
            item.state ? h('span', { className: 'dsh-gitee-status', 'data-state': item.state }, states[item.state] ?? item.state) : null,
            item.created ? h('time', { dateTime: item.created }, item.created.slice(0, 10)) : null,
            h('span', { 'aria-hidden': true }, external ? '↗' : '›')),
        ];
        // PR 列表：整行点击跳 Gitee（企业仓库用 e.gitee.com），「详情」才进入站内视图。
        if (external) {
          return h('li', { key: `${item.repo}/${item.number}`, className: pullLink || onCases ? 'dsh-gitee-split' : null },
            h(External, { className: 'dsh-gitee-row', url: item.url }, content),
            pullLink ? h('button', { className: 'dsh-gitee-mini', onClick: () => onPull(item) }, '详情') : null,
            onCases && (pullLink || item.kind === 'issue') ? h('button', { className: 'dsh-gitee-mini', onClick: () => onCases(item) }, '生成用例') : null);
        }
        return h('li', { key: `${item.repo}/${item.number}` },
          h('button', { className: 'dsh-gitee-row', onClick: () => onPull(item) }, content));
      }));
    }

    function Warnings({ items }) {
      return items.length ? h('details', { open: true },
        h('summary', null, '部分数据可能不完整'),
        h('ul', null, items.map((message, i) => h('li', { key: i }, message)))) : null;
    }

    function Pull({ item, onBack, onCases }) {
      const [refresh, setRefresh] = useState(0);
      const { value: pr, error } = useQuery(new URLSearchParams({ view: 'pull', repo: item.repo, pr: item.number }).toString(), refresh);
      return h(Fragment, null,
        h('div', { className: 'dsh-gitee-toolbar' },
          h('button', { onClick: onBack }, '返回列表'),
          h('button', { onClick: () => onCases(item) }, '生成用例'),
          h(External, { url: item.enterprise && !pr?.enterprise ? item.url : pr?.url ?? item.url, className: 'dsh-gitee-action' }, '在 Gitee 打开 ↗'),
          h('button', { onClick: () => setRefresh(refresh + 1) }, '重新加载')),
        h('h2', null, `#${item.number} ${pr?.title ?? item.title}`),
        error ? h('p', { role: 'alert' }, error) : null,
        !pr && !error ? h('p', { role: 'status' }, '正在加载 PR…') : null,
        pr ? h(Fragment, null,
          h('p', { className: 'dsh-gitee-meta' },
            [pr.repo, pr.state, pr.author, pr.head && pr.base && `${pr.head} → ${pr.base}`, pr.sha].filter(Boolean).join(' · ')),
          h('h2', null, '描述'),
          pr.body ? h(Markdown, { text: pr.body }) : h('p', { className: 'dsh-gitee-meta' }, '无描述')) : null);
    }

    function Icon() {
      return h('img', {
        src: './api/dsh-gitee/workbench?view=icon&v=3', width: 16, height: 16, alt: '',
        'aria-hidden': true, style: { display: 'block', flex: 'none', border: 0, outline: 'none', boxShadow: 'none', filter: 'none' },
      });
    }

    /** 可搜索的多选仓库下拉：按钮只显示已选数量，选项收在弹出层里。 */
    function RepoMultiSelect({ catalog, options, values, onChange, placeholder = '选择仓库', disabled = false, single = false }) {
      const [open, setOpen] = useState(false);
      const [keyword, setKeyword] = useState('');
      const root = useRef(null);
      useEffect(() => {
        if (!open) return;
        const close = event => {
          if (root.current && !root.current.contains(event.target)) setOpen(false);
        };
        const escape = event => { if (event.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', close);
        document.addEventListener('keydown', escape);
        return () => {
          document.removeEventListener('mousedown', close);
          document.removeEventListener('keydown', escape);
        };
      }, [open]);
      const list = useRef(null);
      const needle = keyword.trim().toLowerCase();
      const visible = options.filter(name => name.toLowerCase().includes(needle));
      const { more, loading, loadNext, page, error, active } = catalog;
      useEffect(() => {
        if (!open || !active || !more || error || !list.current) return;
        // 搜索覆盖尚未加载的页；普通浏览只在列表无法滚动时自动补满。
        if (!needle && list.current.scrollHeight > list.current.clientHeight) return;
        const timer = setTimeout(loadNext, needle ? 300 : 100);
        return () => clearTimeout(timer);
      }, [open, active, more, error, needle, page, visible.length]);
      function onScroll({ currentTarget: box }) {
        if (active && more && !error && box.scrollHeight - box.scrollTop - box.clientHeight <= 32) loadNext();
      }
      const toggle = name => onChange(values.includes(name)
        ? values.filter(value => value !== name)
        : [...values, name]);
      return h('div', { className: 'dsh-gitee-multi', ref: root },
        h('button', {
          type: 'button', 'aria-expanded': open, disabled: disabled || catalog.pendingAccount,
          onClick: () => setOpen(!open),
        }, single ? h('span', { className: 'gt-repo-name', title: values[0] }, values[0] || placeholder) : values.length ? `已选 ${values.length} 个仓库` : placeholder, h('span', { 'aria-hidden': true }, ' ▾')),
        open ? h('div', { className: 'dsh-gitee-multi-panel' },
          h('input', {
            type: 'search', value: keyword, placeholder: '搜索仓库', autoFocus: true,
            'aria-label': '搜索仓库', onChange: event => setKeyword(event.target.value),
          }),
          h('div', { className: 'dsh-gitee-multi-options', ref: list, onScroll },
            visible.length ? visible.map(name => h('label', { key: name, className: 'dsh-gitee-multi-option' },
              h('input', { type: single ? 'radio' : 'checkbox', checked: values.includes(name), onChange: () => {
                if (!single) return toggle(name);
                onChange([name]);
                setKeyword('');
                setOpen(false);
              } }),
              h('span', { title: name }, name)))
              : !loading && !more && !error ? h('p', { className: 'dsh-gitee-meta' }, '没有匹配的仓库。') : null),
          error ? h('button', { type: 'button', onClick: catalog.retry }, '重试仓库目录')
            : loading || (needle && more) ? h('span', { role: 'status', className: 'dsh-gitee-meta' },
              needle ? '正在搜索更多仓库…' : '正在加载仓库…') : null,
          h('div', { className: 'dsh-gitee-multi-footer' },
            h('button', { type: 'button', disabled: !values.length, onClick: () => {
              onChange([]);
              if (single) { setKeyword(''); setOpen(false); }
            } }, '清空'),
            !single && h('button', { type: 'button', onClick: () => setOpen(false) }, '完成'))) : null);
    }

    // ------------------------------------------------------------ PR / Issue 列表
    /**
     * 有界全局搜索：复用现有分页接口扫描前 5 页（每仓库最多 100 条）再过滤。
     * 400ms 防抖，参数或关键字变化即取消，避免每敲一个字就打一轮请求。
     */
    function usePagedSearch(baseParams, keyword, refresh) {
      const [state, setState] = useState({ rows: [], scanned: 0, done: false, error: null });
      useEffect(() => {
        const needle = keyword.trim().toLowerCase();
        if (!needle) {
          setState({ rows: [], scanned: 0, done: false, error: null });
          return;
        }
        const controller = new AbortController();
        setState(previous => ({ ...previous, done: false, error: null }));
        const timer = setTimeout(async () => {
          const rows = [];
          let scanned = 0;
          try {
            for (let page = 1; page <= 5; page += 1) {
              const params = new URLSearchParams(baseParams);
              params.set('page', String(page));
              const response = await fetch(`./api/dsh-gitee/workbench?${params}`, { signal: controller.signal });
              const value = await response.json().catch(() => null);
              if (!response.ok) throw new Error(value?.error ?? `搜索失败（HTTP ${response.status}）。`);
              scanned = page;
              rows.push(...(value.rows ?? []));
              if (!value.more) break;
            }
            const matched = rows
              .filter(item => `${item.title} ${item.number} ${item.repo}`.toLowerCase().includes(needle))
              .sort((a, b) => (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0));
            if (!controller.signal.aborted) setState({ rows: matched, scanned, done: true, error: null });
          } catch (error) {
            if (!controller.signal.aborted) setState({ rows: [], scanned, done: true, error: error.message });
          }
        }, 400);
        return () => {
          clearTimeout(timer);
          controller.abort();
        };
      }, [baseParams, keyword, refresh]);
      return state;
    }

    function BrowserList({ account, kind, active, onPull, onCases, catalog }) {
      const issues = kind === 'issues';
      const filters = issues
        ? { all: '全部', created: '我创建的', participated: '我参与的' }
        : { all: '全部', created: '我创建的', testing: '指派我测试', review: '指派我评审' };
      const states = issues
        ? { all: '全部', open: '开启', progressing: '进行中', closed: '已关闭', rejected: '已拒绝' }
        : { all: '全部', open: '开启', merged: '已合并', closed: '已关闭' };
      const saved = filterStore.get(`list:${kind}`) ?? {};
      const [filter, setFilter] = useState(saved.filter ?? (issues ? 'created' : 'all'));
      const [state, setState] = useState(saved.state ?? (issues ? 'all' : 'open'));
      const [keyword, setKeyword] = useState('');
      const [selectedRepos, setSelectedRepos] = useRepoSelection(account, kind);
      useEffect(() => {
        filterStore.set(`list:${kind}`, { filter, state });
      }, [kind, filter, state]);
      const [history, setHistory] = useState([{ page: 1, skip: 0 }]);
      const [refresh, setRefresh] = useState(0);
      const repos = catalog.value?.repositories ?? [];
      const cursor = history[history.length - 1];
      const page = cursor.page;
      const params = new URLSearchParams({ view: kind, filter, page });
      if (cursor.skip) params.set('skip', String(cursor.skip));
      params.set('state', state);
      if (selectedRepos.length) params.set('repo', selectedRepos.join(','));
      const { value, error } = useQuery(active && (issues || selectedRepos.length) ? params.toString() : null, refresh);
      const pages = typeof value?.total === 'number' ? Math.max(1, Math.ceil(value.total / (value.pageSize || 20))) : null;
      const needle = keyword.trim().toLowerCase();
      const search = usePagedSearch(params.toString(), active && (issues || selectedRepos.length) ? keyword : '', refresh);
      // 有关键字时展示有界全局搜索结果，否则展示当前页。
      const rows = needle ? search.rows : (value?.rows ?? []);

      return h('div', null,
        h('div', { className: 'dsh-gitee-toolbar' },
          h('input', {
            type: 'search', value: keyword, placeholder: issues ? '搜索 Issue 标题或编号' : '搜索 PR 标题或编号',
            'aria-label': '搜索标题或编号', onChange: event => setKeyword(event.target.value),
          }),
          issues ? null : h(RepoMultiSelect, { catalog,
            options: [...new Set([...repos, ...selectedRepos])], values: selectedRepos, placeholder: 'PR 仓库',
            onChange: values => { setSelectedRepos(values); setHistory([{ page: 1, skip: 0 }]); },
          }),
          h('label', null, '筛选 ', h('select', { value: filter, onChange: event => {
            setFilter(event.target.value);
            setHistory([{ page: 1, skip: 0 }]);
          } }, Object.entries(filters).map(([key, label]) => h('option', { key, value: key }, label)))),
          h('label', null, '状态 ', h('select', { value: state, onChange: event => {
            setState(event.target.value);
            setHistory([{ page: 1, skip: 0 }]);
          } }, Object.entries(states).map(([key, label]) => h('option', { key, value: key }, label)))),
          h('button', { onClick: () => setRefresh(refresh + 1) }, '刷新列表')),
        catalog.error ? h('p', { role: 'alert' }, catalog.error) : null,
        error ? h('p', { role: 'alert' }, error) : null,
        search.error ? h('p', { role: 'alert' }, search.error) : null,
        !value && !error && !catalog.error && (issues || selectedRepos.length || !catalog.value) ? h('p', { role: 'status' }, '正在加载列表…') : null,
        !issues && catalog.value && !repos.length && !catalog.value.more ? h('p', null, '没有可访问的仓库。') : null,
        !issues && repos.length > 0 && !selectedRepos.length && h('p', { className: 'dsh-gitee-empty' }, '请选择仓库查看 PR。'),
        (value || (needle && (issues || selectedRepos.length))) ? h(Fragment, null,
          h(Warnings, { items: value?.warnings ?? [] }),
          h('p', { className: 'dsh-gitee-meta' },
            needle
              ? `匹配 ${search.rows.length} 条 · 已扫描前 ${search.scanned * 20} 条/仓库${search.done ? '' : '（扫描中…）'}`
              : typeof value.total === 'number'
              ? `共 ${value.total} 条 · 每页 ${value.pageSize ?? 20} 条`
              : `本页 ${value.rows.length} 条`),
          h(ItemList, { rows, onPull, onCases, showRepo: issues || selectedRepos.length > 1, pullLink: !issues }),
          needle ? null : h('div', { className: 'dsh-gitee-toolbar dsh-gitee-pager' },
            h('button', {
              disabled: history.length === 1,
              onClick: () => setHistory(previous => previous.length > 1 ? previous.slice(0, -1) : previous),
            }, '上一页'),
            h('span', null, pages ? `第 ${history.length} / ${pages} 页` : `第 ${history.length} 页`),
            h('button', {
              disabled: !value.more,
              onClick: () => {
                const next = value.nextPage
                  ? { page: value.nextPage, skip: value.nextSkip ?? 0 }
                  : { page: page + 1, skip: 0 };
                setHistory(previous => [...previous, next]);
              },
            }, '下一页'))) : null);
    }

    /** 与宿主 refNameError 同规则，先在页面拦一道。 */
    // ------------------------------------------------------------ 仓库模块（分支 / 标签）
    function refError(name) {
      const value = typeof name === 'string' ? name.trim() : '';
      if (!value) return '名称不能为空。';
      if (value.length > 100) return '名称太长，请控制在 100 个字符以内。';
      if (/[\s~^:?*[\]\\]/.test(value) || value.includes('..') || value.includes('@{')) {
        return '名称包含 Git 引用不允许的字符。';
      }
      if (value === '@') return '名称不能是 @。';
      if (value.startsWith('/') || value.endsWith('/') || value.includes('//')) return '名称中的斜杠位置不合法。';
      if (value.startsWith('.') || value.endsWith('.')) return '名称不能以点开头或结尾。';
      if (value.split('/').some(part => part.startsWith('.') || part.endsWith('.lock'))) {
        return '名称的每一段都不能以点开头，也不能以 .lock 结尾。';
      }
      return null;
    }

    function RefRows({ kind, value, defaultBranch, web, showRepo = false }) {
      if (!value) return h('p', { role: 'status' }, '正在加载…');
      if (!value.rows.length) return h('p', { className: 'dsh-gitee-empty' }, kind === 'branches' ? '没有分支。' : '还没有标签。');
      return h('ul', { className: 'dsh-gitee-list' }, value.rows.map(row => h('li', { key: `${row.repo ?? ''}/${row.name}` },
        h(External, { url: `${row.web ?? web}/tree/${encodeURIComponent(row.name)}`, className: 'dsh-gitee-row' },
          h('span', { className: 'dsh-gitee-number' }, row.sha || '—'),
          h('span', { className: 'dsh-gitee-row-main' },
            h('span', { className: 'dsh-gitee-row-title' }, row.name, ' ',
              kind === 'branches' && (row.isDefault || row.name === defaultBranch) ? h('span', { className: 'dsh-gitee-status' }, '默认') : null,
              kind === 'branches' && row.protected ? h('span', { className: 'dsh-gitee-status', title: '保护分支' }, '🔒 保护') : null),
            h('span', { className: 'dsh-gitee-meta' },
              [showRepo ? row.repo : null, row.message || (kind === 'tags' ? '无描述' : '')].filter(Boolean).join(' · '))),
          h('span', { className: 'dsh-gitee-row-end' },
            row.committed ? h('time', { dateTime: row.committed }, row.committed.slice(0, 10)) : null,
            h('span', { 'aria-hidden': true }, '↗'))))));
    }

    function Source({ text }) {
      const pre = { className: 'gt-source' };
      if (text.length > 65000 || text.split('\n', 1501).length > 1500) return h('pre', pre, text);
      const tokens = /(\/\/.*|^\s*#.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:async|await|function|const|let|var|if|else|return|class|import|from|export|default|def|for|in|public|private|void|new|true|false|null|throw|try|catch)\b)/g;
      return h('pre', pre, text.split('\n').map((line, i) =>
        h('div', { key: i }, line.split(tokens).map((part, j) => {
          if (!(j % 2)) return part;
          const color = /^\s*(#|\/\/)/.test(part) ? 'var(--g-sub)' : /^["']/.test(part)
            ? 'light-dark(#087558,#7ddcb3)' : 'light-dark(#7036b1,#c8a4ff)';
          return h('span', { key: j, style: { color } }, part);
        }))));
    }

    /** 版本下拉：点击当前分支展开，分支 / 标签分组，超出高度可滚动。 */
    function RefSelect({ refName, branches, tags, onChange }) {
      const [open, setOpen] = useState(false);
      const root = useRef(null);
      useEffect(() => {
        if (!open) return;
        const close = event => {
          if (root.current && !root.current.contains(event.target)) setOpen(false);
        };
        const escape = event => { if (event.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', close);
        document.addEventListener('keydown', escape);
        return () => {
          document.removeEventListener('mousedown', close);
          document.removeEventListener('keydown', escape);
        };
      }, [open]);
      const item = (name, tag) => h('button', {
        key: String(tag) + name, type: 'button', className: 'dsh-gitee-refselect-item',
        'aria-current': name === refName,
        onClick: () => { onChange(name, tag); setOpen(false); },
      }, h('span', { title: name }, name), name === refName ? h('span', { 'aria-hidden': true }, '✓') : null);
      return h('div', { className: 'dsh-gitee-refselect', ref: root },
        h('button', { type: 'button', 'aria-expanded': open, onClick: () => setOpen(!open) },
          h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
            h('path', { d: 'M4 1v10M12 5c0 5-8 2-8 6' }),
            h('circle', { cx: 4, cy: 13, r: 2 }), h('circle', { cx: 12, cy: 3, r: 2 })),
          h('span', { className: 'gt-ref-name', title: refName }, refName || '选择版本'), ' ▾'),
        open ? h('div', { className: 'dsh-gitee-refselect-panel', role: 'listbox', 'aria-label': '选择分支或标签' },
          h('div', { className: 'dsh-gitee-refselect-group' }, '分支'),
          branches.length ? branches.map(name => item(name, false)) : h('p', { className: 'dsh-gitee-meta' }, '正在加载…'),
          h('div', { className: 'dsh-gitee-refselect-group' }, '标签'),
          tags.map(name => item(name, true))) : null);
    }

    function quickDefaults(ref) {
      const now = new Date();
      const stamp = [now.getFullYear(), now.getMonth() + 1, now.getDate(), '-', now.getHours(), now.getMinutes(), now.getSeconds()]
        .map(n => n === '-' ? n : String(n).padStart(2, '0')).join('');
      return { refs: ref, base: ref, name: 'test/pr-' + stamp, path: 'tmp.txt',
        content: 'Test PR\n' + now.toLocaleString() + '\n', message: 'test: add tmp.txt',
        title: '测试PR ' + stamp, body: '用于验证 PR 相关功能' };
    }

    function showQuickDialog(dialog) {
      if (dialog && !dialog.open) dialog.showModal();
    }

    function QuickCreate({ repo, refName, branches, canPush, onRefresh }) {
      const [mode, setMode] = useState('');
      const [form, setForm] = useState({});
      const [result, setResult] = useState({});
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState('');
      const task = useRef(null);
      const quick = mode === 'quick';
      const action = (label, onClick, disabled = false) => h('button', { type: 'button', disabled: busy || disabled, onClick }, label);
      function start(next) {
        task.current = null;
        setMode(next);
        setForm(quickDefaults(refName));
        setResult({});
        setError('');
      }
      const update = patch => setForm({ ...form, ...patch });
      const field = (name, label, type = 'input') => h('label', {
        className: ['title', 'body', 'content'].includes(name) ? 'gt-wide' : undefined,
      }, label,
        h(type, { value: form[name], required: name !== 'body', rows: type === 'textarea' ? 2 : undefined,
          onChange: e => update({ [name]: e.target.value, ...(name === 'refs' && form.base === form.refs ? { base: e.target.value } : {}) }) },
          type === 'select' ? branches.map(name => h('option', { key: name, value: name }, name)) : null));
      async function run() {
        if (busy) return;
        const invalid = refError(form.name);
        if (invalid) return setError(invalid);
        setBusy(true);
        setError('');
        let started = Boolean(result.step);
        try {
          if (!quick) {
            await sendJson({ action: 'branch.create', repo, refs: form.refs, name: form.name });
            setResult({ step: 'done' });
          } else {
            // 首次请求固定表单快照，后续只用任务编号继续，避免重复写入。
            const resume = started;
            task.current ??= crypto.randomUUID();
            let payload = { action: 'quick.step', id: task.current, resume,
              ...(!resume ? { repo, ...form } : {}), sha: result.sha };
            for (;;) {
              const next = await sendJson(payload);
              started = true;
              setResult(previous => ({ commit: previous.commit, ...next }));
              if (!['file', 'pull'].includes(next.step)) break;
              payload = { action: 'quick.step', id: task.current, resume: true };
            }
          }
          onRefresh();
        } catch (err) {
          setError(err.message);
          if (!started) task.current = null;
        } finally { setBusy(false); }
      }
      const disabled = !canPush || !refName;
      const toolbar = { className: 'dsh-gitee-toolbar' };
      const actions = h('div', { className: 'gt-create-actions' },
        action('＋ 新建分支', () => start('branch'), disabled),
        action('＋ 快速创建 PR', () => start('quick'), disabled),
        disabled && h('span', { className: 'dsh-gitee-meta' }, !canPush ? '没有推送权限' : '请选择分支'));
      if (!mode) return actions;
      const { step, commit, number, url } = result;
      const done = step === 'done';
      const panel = h('form', { className: 'dsh-gitee-create', onSubmit: e => { e.preventDefault(); if (!busy && !step) run(); } },
        h('strong', null, quick ? '快速创建 PR' : '新建分支', ' · ', repo),
        !step && !busy && h('div', { className: quick ? 'gt-fields' : 'dsh-gitee-create-fields' },
          field('refs', '基准分支', 'select'),
          quick && field('base', 'PR 目标分支', 'select'),
          h('div', { className: quick ? 'gt-name' : 'dsh-gitee-create-fields' },
            field('name', '新建分支'),
            h('div', toolbar, action('重新生成名称', () => update({ name: quickDefaults(refName).name })))),
          quick && h(Fragment, null, field('path', '文件路径'), field('message', '提交信息'),
            field('content', '文件内容', 'textarea'), field('title', 'PR 标题'), field('body', 'PR 描述', 'textarea'))),
        h('div', { className: 'dsh-gitee-meta' }, '从 ', form.refs, ' 创建 ', form.name,
          quick && ' · 提交 ' + form.path + ' · ' + form.name + ' → ' + form.base),
        h('div', { role: 'status' },
          step && '✓ 已创建分支 ' + form.name,
          commit && ' · ✓ 已提交 ' + commit.slice(0, 8),
          busy && (step === 'pull' ? ' · 正在创建 PR…' : step ? ' · 正在提交文件…' : '正在创建分支…')),
        step === 'confirm' && !busy && h('p', null, form.path, ' 已存在。仅更新新分支中的文件，是否继续？'),
        error && h('p', { role: 'alert' }, error),
        done && quick && h('div', toolbar,
          h(External, { url }, (result.existing ? '已有 PR #' : '查看 PR #') + number + ' ↗'),
          action('复制链接', () => navigator.clipboard.writeText(url).catch(() => setError(url))),
          action('再次创建', () => start('quick'))),
        h('div', toolbar, action(done ? '完成' : step ? '关闭（保留已完成操作）' : '取消', () => start('')),
          !done && !busy && (step ? action(step === 'confirm' ? '确认更新并继续' : '重试当前步骤', run)
            : h('button', { type: 'submit' }, quick ? '确认创建 PR' : '确认创建分支'))));
      if (!quick) return panel;
      return h(Fragment, null, actions, h('dialog', {
        className: 'gt-pr-dialog', ref: showQuickDialog, 'aria-label': '快速创建 PR',
        onCancel: event => { event.preventDefault(); if (!busy) start(''); },
      }, panel));
    }

    function CopyMenu({ path, link, web, copy }) {
      const [open, setOpen] = useState(false);
      const trigger = useRef(null);
      const items = path ? [['复制路径', path]] : [['复制 HTTPS', web + '.git'], ['复制 SSH', 'git@gitee.com:' + web.slice('https://gitee.com/'.length) + '.git']];
      return h('div', { className: 'gt-copy',
        onBlur: e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); },
        onKeyDown: e => { if (e.key === 'Escape') { setOpen(false); trigger.current.focus(); } },
      },
        h('button', { ref: trigger, 'aria-expanded': open, onClick: () => setOpen(!open) }, '复制 ▾'),
        open && h('div', { className: 'gt-copy-panel' },
          [['复制链接', link], ...items].map(([label, text]) => h('button', {
            key: label, onMouseDown: e => e.preventDefault(),
            onClick: () => { setOpen(false); trigger.current.focus(); copy(text); },
          }, label))));
    }

    function CodeBrowser({ repo, info, refresh, onRefresh }) {
      const [isTag, setIsTag] = useState(false);
      const root = { path: '', type: 'dir' };
      const [entry, open] = useState(root);
      const [version, select] = useState('');
      const [raw, setRaw] = useState(false);
      const [copied, report] = useState('');
      const branchRefs = useQuery(new URLSearchParams({ view: 'branches', repo, page: 1 }).toString(), refresh);
      const tagRefs = useQuery(new URLSearchParams({ view: 'tags', repo, page: 1 }).toString(), refresh);
      const branches = [...new Set([info.defaultBranch, ...(branchRefs.value?.rows ?? []).map(row => row.name)].filter(Boolean))];
      // 默认选中默认分支；没有默认分支时退到列表第一个分支。
      const ref = version || info.defaultBranch || (branchRefs.value?.rows?.[0]?.name ?? '');
      const { path } = entry;
      const dir = entry.type === 'dir';
      const parts = path ? path.split('/') : [];
      const web = 'https://gitee.com/' + repo;
      const link = (info.web || web) + (dir ? '/tree/' : '/blob/') + encodeURIComponent(ref) + '/' + parts.map(encodeURIComponent).join('/');
      const query = item => !ref || !item || item.size > 1048576 ? null :
        new URLSearchParams({ view: 'contents', repo, ref, path: item.path, sha: item.sha || '' }).toString();
      const { value, error } = useQuery(query(entry), refresh);
      const readme = value?.entries?.find(item => item.type === 'file' && /^readme(\.md|\.markdown)?$/i.test(item.name));
      const preview = useQuery(query(readme), refresh);
      const markdown = /\.(md|markdown)$/i.test(path);
      const button = (label, onClick, attrs) => h('button', { onClick, ...attrs }, label);
      const go = item => { open(item); setRaw(false); report(''); };
      const up = depth => go({ path: parts.slice(0, depth).join('/'), type: 'dir' });
      async function copy(text) {
        try { await navigator.clipboard.writeText(text); report('已复制'); }
        catch { report('复制失败，请手动复制 ' + text); }
      }
      useEffect(() => {
        if (copied !== '已复制') return;
        const timer = setTimeout(() => report(''), 1800);
        return () => clearTimeout(timer);
      }, [copied]);
      const toolbar = { className: 'dsh-gitee-toolbar' };
      const note = text => h('p', { className: 'dsh-gitee-meta', role: 'status' }, text);
      return h(Fragment, null,
        h('div', { className: 'dsh-gitee-toolbar gt-code-tools' },
          h(RefSelect, {
            refName: ref,
            branches,
            tags: (tagRefs.value?.rows ?? []).map(row => row.name),
            onChange: (name, tag) => { setIsTag(tag); select(name); go(root); },
          }),
          h(CopyMenu, { path, link, web, copy }),
          h(QuickCreate, { key: String(isTag) + ref, repo, refName: isTag ? '' : ref, branches,
            canPush: info.permission?.push || info.permission?.admin, onRefresh })),
        path && h('div', { className: 'dsh-gitee-toolbar gt-crumb' },
          button(repo.split('/').at(-1), () => up(0)),
          parts.map((name, i) => h(Fragment, { key: i }, ' / ', i === parts.length - 1 ? h('strong', null, name) : button(name, () => up(i + 1))))),
        copied && note(copied),
        error && h('p', { role: 'alert' }, error),
        !ref ? note('仓库尚无默认分支，请选择版本。') :
        entry.size > 1048576 ? note('文件超过 1 MB，请在 Gitee 查看。') :
        !value ? (!error && note('正在加载' + (dir ? '目录' : '文件') + '…')) :
        value.entries ? h(Fragment, null,
          h('ul', { className: 'dsh-gitee-list' },
            path && h('li', null, button('↑  返回上级', () => up(parts.length - 1), { className: 'gt-entry' })),
            value.entries.map(item => {
              const folder = item.type === 'dir';
              return h('li', { key: item.path }, h('button', { className: 'gt-entry', onClick: () => go(item) },
                h('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: folder ? '#6498d9' : 'none', stroke: folder ? '#6498d9' : 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round', 'aria-hidden': true },
                  h('path', { d: folder ? 'M2 5h8l2 3h10v12H2Z' : 'M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8M8 16h6' })),
                item.name, h('small', null, folder ? '›' : !item.size ? '' : item.size >= 1024 ? (item.size / 1024).toFixed(1) + ' KB' : item.size + ' B')));
            })),
          !value.entries.length && note('空目录'),
          readme && readme.size <= 1048576 && h('section', { className: 'gt-panel' }, h('header', null, readme.name),
            preview.value?.text != null ? h(Markdown, { text: preview.value.text }) : note(preview.error || preview.value?.unavailable || '正在加载 README…'))) :
        h('section', { className: 'gt-panel' },
          h('header', toolbar, entry.name,
            markdown && value.text != null && button(raw ? '预览' : '源码', () => setRaw(!raw)),
            h(External, { url: link }, '在 Gitee 查看 ↗')),
          value.unavailable ? note(value.unavailable) : value.image ? h('img', { src: value.image, alt: path, style: { maxWidth: '100%' } }) :
          markdown && !raw ? h(Markdown, { text: value.text }) : h(Source, { text: value.text })));
    }

    function RepoBrowser({ account, active, catalog }) {
      const [selectedRepos, setSelectedRepos] = useRepoSelection(account, 'repo-browser');
      const [sub, setSub] = useState('code');
      const [page, setPage] = useState(1);
      const [refresh, setRefresh] = useState(0);
      const [creating, setCreating] = useState(null);
      const [name, setName] = useState('');
      const [refs, setRefs] = useState('');
      const [message, setMessage] = useState('');
      const [confirm, setConfirm] = useState(null);
      const [notice, setNotice] = useState(null);
      const [busy, setBusy] = useState(false);
      const repos = catalog.value?.repositories ?? [];
      const single = sub === 'code' || selectedRepos.length === 1 ? selectedRepos[0] : '';
      const encoded = encodeURIComponent(selectedRepos.join(','));
      const context = useQuery(active && single ? `view=repository&repo=${encodeURIComponent(single)}` : null, refresh);
      const branches = useQuery(active && selectedRepos.length && (sub === 'branches' || creating) ? `view=branches&repo=${encoded}&page=${sub === 'branches' ? page : 1}` : null, refresh);
      // 管理列表按需加载，代码页的版本选择器独立请求。
      const tags = useQuery(active && selectedRepos.length && (sub === 'tags' || creating) ? `view=tags&repo=${encoded}&page=${sub === 'tags' ? page : 1}` : null, refresh);
      const info = context.value;
      const canPush = Boolean(single && (info?.permission?.admin || info?.permission?.push));
      const listing = sub === 'branches' ? branches : tags;
      const value = listing.value;
      const refOptions = [...new Set([
        info?.defaultBranch,
        ...(branches.value?.rows ?? []).map(row => row.name),
        ...(tags.value?.rows ?? []).map(row => row.name),
      ].filter(Boolean))];
      const web = info?.web ?? value?.rows?.find(row => row.repo === selectedRepos[0])?.web;
      const pages = typeof value?.total === 'number' ? Math.max(1, Math.ceil(value.total / (value.pageSize || 20))) : null;

      function openCreate(kind) {
        setCreating(kind);
        setName('');
        setMessage('');
        setNotice(null);
        setConfirm(null);
        setRefs(info?.defaultBranch || refOptions[0] || '');
      }

      function submit(event) {
        event.preventDefault();
        const invalid = refError(name);
        if (invalid) {
          setNotice({ tone: 'bad', text: invalid });
          return;
        }
        setConfirm({
          action: creating === 'branch' ? 'branch.create' : 'tag.create',
          repo: single, refs, name: name.trim(), message,
        });
      }

      async function run() {
        if (!confirm) return;
        setBusy(true);
        setNotice(null);
        try {
          await sendJson(confirm);
          setNotice({ tone: 'ok', text: `已创建 ${confirm.name}` });
          setCreating(null);
          setConfirm(null);
          setPage(1);
          setRefresh(current => current + 1);
        } catch (failure) {
          setNotice({ tone: 'bad', text: failure.message });
          setConfirm(null);
        } finally {
          setBusy(false);
        }
      }

      return h('div', { className: 'gt-repository' },
        h('div', { className: 'dsh-gitee-toolbar gt-repo-head' },
          h(RepoMultiSelect, { catalog,
            options: [...new Set([...repos, ...selectedRepos])], single: sub === 'code',
            values: sub === 'code' ? selectedRepos.slice(0, 1) : selectedRepos, placeholder: '仓库',
            onChange: values => {
              setSelectedRepos(values);
              setPage(1);
              setCreating(null);
              setConfirm(null);
            },
          }),
          h('div', { className: 'dsh-gitee-seg', role: 'tablist', 'aria-label': '仓库子页' },
            [['code', '代码'], ['branches', '分支'], ['tags', '标签']].map(([key, label]) =>
              h('button', {
                key, role: 'tab', 'aria-selected': sub === key, 'aria-pressed': sub === key,
                onClick: () => { setSub(key); setPage(1); setCreating(null); setConfirm(null); setNotice(null); },
              }, label))),
          h('div', { className: 'gt-repo-tools' },
            web && h(External, { url: web, className: 'dsh-gitee-action' }, '在 Gitee 打开 ↗'),
            h('button', { onClick: () => setRefresh(current => current + 1) }, '刷新'))),
        sub !== 'code' && canPush && h('div', { className: 'dsh-gitee-subactions' },
          h('button', { onClick: () => openCreate('branch') }, '新建分支'),
          h('button', { onClick: () => openCreate('tag') }, '新建标签')),
        sub !== 'code' && selectedRepos.length > 1 ? h('p', { className: 'dsh-gitee-meta' }, '多选仓库时仅支持浏览，创建分支 / 标签请只选择一个仓库。') : null,
        sub !== 'code' && single && info && !canPush ? h('p', { className: 'dsh-gitee-meta' }, '当前账号在这个仓库没有推送权限，只能查看，不能创建分支或标签。') : null,
        catalog.error ? h('p', { role: 'alert' }, catalog.error) : null,
        context.error ? h('p', { role: 'alert' }, context.error) : null,
        listing.error ? h('p', { role: 'alert' }, listing.error) : null,
        // 多选仓库时单个仓库失败不会中断整页，必须把 warnings 摆出来，否则看起来像“没数据”。
        value?.warnings?.length ? h(Warnings, { items: value.warnings }) : null,
        creating ? h('form', { className: 'dsh-gitee-create', onSubmit: submit },
          h('h2', null, creating === 'branch' ? '新建分支' : '新建标签'),
          h('label', null, '名称', h('input', {
            type: 'text', value: name, required: true, autoComplete: 'off', spellCheck: false,
            placeholder: creating === 'branch' ? 'feature/login-optimize' : 'v1.0.0',
            onChange: event => setName(event.target.value),
          })),
          h('label', null, '起点（分支或标签）', h('select', { value: refs, onChange: event => setRefs(event.target.value) },
            refOptions.length ? null : h('option', { value: '' }, info?.defaultBranch || 'master'),
            refOptions.map(item => h('option', { key: item, value: item }, item)))),
          creating === 'tag' ? h('label', null, '描述（可选）', h('input', {
            type: 'text', value: message, onChange: event => setMessage(event.target.value),
          })) : null,
          h('div', { className: 'dsh-gitee-toolbar' },
            h('button', { type: 'submit' }, '下一步'),
            h('button', { type: 'button', onClick: () => { setCreating(null); setConfirm(null); } }, '取消'))) : null,
        confirm ? h('p', { className: 'dsh-gitee-empty', role: 'alert' },
          `将在 ${confirm.repo} 基于 ${confirm.refs || info?.defaultBranch || 'master'} 创建${confirm.action === 'branch.create' ? '分支' : '标签'}「${confirm.name}」。 `,
          h('button', { disabled: busy, onClick: run }, busy ? '创建中…' : '确认创建'),
          ' ',
          h('button', { disabled: busy, onClick: () => setConfirm(null) }, '取消')) : null,
        notice ? h('p', { role: notice.tone === 'bad' ? 'alert' : 'status',
          style: { color: notice.tone === 'bad' ? 'var(--dsw-alias-state-error-primary,#c71d23)' : 'var(--g-sub)' } }, notice.text) : null,
        sub !== 'code' && typeof value?.total === 'number' && h('p', { className: 'dsh-gitee-meta' },
          `共 ${value.total} 个${sub === 'branches' ? '分支' : '标签'}`),
        !selectedRepos.length ? h('p', { className: 'dsh-gitee-empty' }, '请选择仓库。')
          : sub === 'code' ? (info ? h(CodeBrowser, { key: single, repo: single, info, refresh, onRefresh: () => setRefresh(n => n + 1) })
          : !context.error && !catalog.error ? h('p', { role: 'status' }, '正在加载仓库…') : null)
          : h(RefRows, { kind: sub, value, defaultBranch: info?.defaultBranch, web, showRepo: selectedRepos.length > 1 }),
        value ? h('div', { className: 'dsh-gitee-toolbar dsh-gitee-pager' },
          h('button', { disabled: page === 1, onClick: () => setPage(page - 1) }, '上一页'),
          h('span', { className: 'dsh-gitee-meta' }, pages ? `第 ${page} / ${pages} 页` : `第 ${page} 页`),
          h('button', { disabled: !value.more, onClick: () => setPage(page + 1) }, '下一页')) : null);
    }

    // ------------------------------------------------------------ 设置（私人令牌）
    const caseRequest = (action, data) => sendJson({ action: 'case.' + action, ...data });
    const caseBar = { className: 'dsh-gitee-toolbar' };
    const caseMeta = { className: 'dsh-gitee-meta' };
    function CaseSettings() {
      const [config, setConfig] = useState(null);
      const [path, setPath] = useState('');
      const [mode, setMode] = useState('default');
      const [address, setAddress] = useState('');
      const [model, setModel] = useState('');
      const [key, setKey] = useState('');
      const [clearKey, setClearKey] = useState(false);
      function loadModel(data) {
        setConfig(data);
        setMode(data.address ? 'custom' : 'default');
        setAddress(data.address || '');
        setModel(data.address ? data.model : '');
        setKey('');
        setClearKey(false);
      }
      const [message, report] = useState('');
      const [busy, setBusy] = useState(false);
      useEffect(() => {
        caseRequest('settings').then(data => { loadModel(data); setPath(data.outputDir); }).catch(e => report(e.message));
      }, []);
      async function run(action, value) {
        setBusy(true);
        try {
          const data = await caseRequest(action, action === 'model'
            ? { mode, address, model, key, clearKey } : { path: value });
          if (action === 'model') { loadModel(data); report('已保存模型设置。'); }
          if (action === 'pick' && data.path) setPath(data.path);
          if (action === 'save') { setPath(data.outputDir); report('已保存输出目录。'); }
        } catch (e) { report(e.message); }
        finally { setBusy(false); }
      }
      return h(Fragment, null, h('h2', null, '测试用例'),
        config && h('div', { className: 'dsh-gitee-create' },
          h('label', null, '输出目录', h('input', { value: path, placeholder: config.fallback, disabled: busy,
            onChange: e => { setPath(e.target.value); report(''); } })),
          h('div', caseBar, ...[['选择目录','pick'],['保存目录','save'],['恢复默认','save'],['打开已保存目录','open']].map(([label, action]) =>
            h('button', { key: label, disabled: busy, onClick: () => run(action, label === '恢复默认' ? '' : path) }, label))),
          h('div', caseMeta, '留空默认保存至 ', config.fallback),
          h('label', null, '模型来源', h('select', { value: mode, disabled: busy, onChange: e => { setMode(e.target.value); report(''); } },
            h('option', { value: 'default' }, '跟随 Harness 默认模型'),
            h('option', { value: 'custom' }, '自定义 · OpenAI 兼容接口'))),
          mode === 'custom' && h(Fragment, null,
            h('label', null, '模型地址', h('input', { value: address, disabled: busy, placeholder: 'https://example.com/v1',
              onChange: e => { setAddress(e.target.value); setKey(''); } })),
            h('label', null, '模型名称', h('input', { value: model, disabled: busy, placeholder: '填写模型 ID', onChange: e => setModel(e.target.value) })),
            h('label', null, 'API Key', h('input', { type: 'password', autoComplete: 'off', value: key, disabled: busy || clearKey,
              placeholder: config.hasKey && address === config.address ? '已保存，留空保留' : '可选', onChange: e => setKey(e.target.value) })),
            config.hasKey && h('label', null, h('input', { type: 'checkbox', checked: clearKey, disabled: busy,
              onChange: e => { setClearKey(e.target.checked); setKey(''); } }), '清除已保存的密钥')),
          h('div', caseMeta, config.ready ? '当前模型 · ' + config.provider + ' / ' + config.model : '尚未配置模型',
            config.hasKey && '。保存新地址或切回默认模式会删除旧密钥。'),
          h('div', caseBar, h('button', { disabled: busy, onClick: () => run('model') }, '保存模型')) ),
        message && h('p', { role: 'status' }, message));
    }

    function Testcases({ item, onSelect }) {
      const [data, setData] = useState(null);
      const [detail, show] = useState(null);
      const [prompt, setPrompt] = useState('');
      const [error, report] = useState('');
      const [busy, setBusy] = useState(false);
      const [refresh, reload] = useState(0);
      const refreshList = () => reload(n => n + 1);
      useEffect(() => {
        let active = true, timer;
        async function poll() {
          try {
            const current = await caseRequest('list');
            if (!active) return;
            setData(current);
            if (current.task?.running) timer = setTimeout(poll, 1800);
          } catch (e) { if (active) report(e.message); }
        }
        poll();
        return () => { active = false; clearTimeout(timer); };
      }, [refresh]);
      async function run(action, options) {
        setBusy(true);
        report('');
        try {
          const response = await caseRequest(action, options);
          if (action === 'read') show(response);
          if (action === 'generate') { setData({ ...data, task: response }); refreshList(); }
        } catch (e) { report(e.message); }
        finally { setBusy(false); }
      }
      const button = (label, onClick, disabled = false) => h('button', { disabled: busy || disabled, onClick }, label);
      const task = data?.task;
      const entry = detail?.entry;
      const alert = error && h('p', { role: 'alert' }, error);
      if (entry) return h(Fragment, null,
        h('div', caseBar, button('返回列表', () => { show(null); report(''); }),
          button('打开目录', () => run('open', { id: entry.id })),
          button('重新生成', () => { show(null); onSelect(entry); }, task?.running)),
        alert, h('h2', null, entry.repo, entry.kind === 'issue' ? ' Issue #' : ' PR #', entry.number, ' · ', entry.title),
        h('p', caseMeta, entry.count, ' 条 · ', entry.model, ' · ', entry.path),
        (entry.partial || entry.truncated) && h('p', { role: 'status' }, '输入或模型输出已截断，请核对覆盖范围。'),
        h(Markdown, { text: detail.markdown }));
      return h(Fragment, null, alert,
        item && h('div', { className: 'dsh-gitee-create' },
          h('strong', null, item.repo, item.kind === 'issue' ? ' Issue #' : ' PR #', item.number, ' · ', item.title),
          h('label', null, '补充要求（可选）', h('textarea', { rows: 2, maxLength: 1000, value: prompt, onChange: e => setPrompt(e.target.value) })),
          h('div', caseMeta, data?.ready ? (item.kind === 'issue' ? '确认后将 Issue 标题、正文和补充要求发送至 ' : '确认后将 PR 信息、文件差异和补充要求发送至 ') + data.provider + ' / ' + data.model + '，可能消耗模型额度。' : data ? '请先在设置中配置测试用例模型。' : '读取模型配置…'),
          data && h('div', caseMeta, 'Markdown 和 CSV 将保存至 ', data.outputDir),
          h('div', caseBar, button('取消', () => onSelect(null)),
            button(item.id ? '确认重新生成' : '确认生成', () => run('generate', {
              kind: item.kind, repo: item.repo, number: item.number, model: data.model, provider: data.provider, prompt, force: Boolean(item.id),
            }), !data?.ready || task?.running))),
        task && h('div', caseBar, h('span', { role: 'status' }, task.repo, task.kind === 'issue' ? ' Issue #' : ' PR #', task.number, ' · ', task.error || task.status),
          task.id && button('查看结果', () => run('read', { id: task.id }))),
        h('h2', null, '历史记录'),
        data && !item && h('div', caseMeta, '当前目录 · ', data.outputDir),
        !item && h('div', caseBar, button('从 PR 列表选择', () => onSelect('pulls')), button('从 Issue 列表选择', () => onSelect('issues')), button('刷新', refreshList)),
        data?.history.length ? h('ul', { className: 'dsh-gitee-list' }, data.history.map(row =>
          h('li', { key: row.id }, h('button', { className: 'gt-entry', onClick: () => run('read', { id: row.id }) },
            h('span', null, row.repo, row.kind === 'issue' ? ' Issue #' : ' PR #', row.number, ' · ', row.title),
            h('small', null, row.count, ' 条 · ', new Date(row.generatedAt).toLocaleString())))))
          : h('p', caseMeta, data ? '暂无记录。在 PR 或 Issue 列表中点击「生成用例」开始。' : error ? '' : '正在加载…'));
    }

    function Settings({ onSaved }) {
      const [refresh, setRefresh] = useState(0);
      const [token, setToken] = useState('');
      const [busy, setBusy] = useState('');
      const [notice, setNotice] = useState(null);
      const { value, error } = useQuery('view=settings', refresh);

      async function run(label, action) {
        setBusy(label);
        setNotice(null);
        try {
          const result = await action();
          setRefresh(current => current + 1);
          onSaved?.();
          return result;
        } catch (failure) {
          setNotice({ tone: 'bad', text: failure.message });
          return null;
        } finally {
          setBusy('');
        }
      }

      const submit = event => {
        event.preventDefault();
        run('token', async () => {
          const result = await sendJson({ action: 'token', token });
          setToken('');
          setNotice({ tone: 'ok', text: `已验证并保存，当前账号 @${result.account}` });
        });
      };

      const logout = () => run('logout', async () => {
        await sendJson({ action: 'logout' });
        setNotice({ tone: 'ok', text: '已清除令牌和本地配置，测试用例设置已恢复默认。' });
      });

      return h('div', null,
        h('p', { className: 'dsh-gitee-meta' },
          '令牌只保存在 DSH 的凭据存储里，不读环境变量、不读本地配置文件。',
          ' ', h(External, { url: 'https://gitee.com/profile/personal_access_tokens' }, '管理 Gitee 私人令牌 ↗')),
        error ? h('p', { role: 'alert' }, error) : null,
        h('h2', null, '登录'),
        value?.configured
          ? h('p', { className: 'dsh-gitee-meta' }, `已保存令牌${value.account ? `，账号 @${value.account}` : '（当前无法验证）'}。`)
          : h('p', { className: 'dsh-gitee-meta' }, '尚未保存令牌。'),
        h('form', { className: 'dsh-gitee-toolbar', onSubmit: submit },
          h('label', null, '私人令牌 ',
            h('input', {
              type: 'password', value: token, autoComplete: 'off', spellCheck: false,
              placeholder: '粘贴 Gitee 私人令牌', 'aria-label': 'Gitee 私人令牌',
              style: { minWidth: 'min(60vw,320px)', minHeight: '32px', padding: '4px 11px',
                border: '1px solid var(--g-line)', borderRadius: '8px', background: 'transparent',
                color: 'inherit', font: 'inherit', fontSize: '13px' },
              onChange: event => setToken(event.target.value),
            })),
          h('button', { type: 'submit', disabled: busy === 'token' || !token.trim() },
            busy === 'token' ? '验证中…' : '保存并验证'),
          value?.configured
            ? h('button', { type: 'button', disabled: Boolean(busy), title: '同时清除本地状态、测试用例目录设置和自定义模型配置，保留生成文件', onClick: logout }, '清除令牌')
            : null),
        notice ? h('p', { role: notice.tone === 'bad' ? 'alert' : 'status',
          style: { color: notice.tone === 'bad' ? 'var(--dsw-alias-state-error-primary,#c71d23)' : 'var(--g-sub)' } }, notice.text) : null, h(CaseSettings, { key: refresh }));
    }

    // ------------------------------------------------------------ 工作台与入口
    function TaskSection({ title, query, page, change, onPull }) {
      const { value, error } = query;
      return h('section', { 'aria-label': title },
        h('h2', null, value?.configured && page === 1 && !value.more && !value.warnings?.length
          ? title + '（' + value.rows.length + '）' : title),
        error && h('p', { role: 'alert' }, error),
        !value && !error && h('p', { role: 'status' }, '正在加载…'),
        value?.configured && h(Fragment, null,
          h(Warnings, { items: value.warnings ?? [] }),
          h(ItemList, { rows: value.rows, onPull }),
          (page > 1 || value.more) && h('div', { className: 'dsh-gitee-toolbar dsh-gitee-pager' },
            h('button', { disabled: page === 1, onClick: () => change(page - 1) }, '上一页'),
            h('span', { className: 'dsh-gitee-meta' }, `第 ${page} 页 · 本页 ${value.rows.length} 条`),
            h('button', { disabled: !value.more, onClick: () => change(page + 1) }, '下一页'))),
        !value && error && page > 1 && h('button', { onClick: () => change(page - 1) }, '上一页'));
    }

    function Workbench() {
      const [generation, setGeneration] = useState(0);
      // 重开工作台时从宿主确认账号，避免回放上一个账号的选择。
      const identity = useQuery('view=settings&generation=' + generation, generation, false);
      const account = identity.value?.account || '';
      const [selectedRepos, setSelectedRepos] = useRepoSelection(account, 'inbox');
      const [menu, setMenu] = useState('inbox');
      const [pull, setPull] = useState(null);
      const [caseItem, selectCase] = useState(null);
      function onCases(item) {
        const list = item === 'pulls' || item === 'issues';
        selectCase(list ? null : item);
        setPull(null);
        setMenu(list ? item : 'cases');
      }
      const [pages, setPages] = useState({});
      const [messagePage, setMessagePage] = useState(1);
      const [messageRefresh, setMessageRefresh] = useState(0);
      const [refresh, setRefresh] = useState(0);
      const [repositoryPage, setRepositoryPage] = useState(1);
      const [repoOptions, setRepoOptions] = useState([]);
      const needsCatalog = ['inbox', 'pulls', 'repos'].includes(menu) && !pull;
      const [catalogRefresh, setCatalogRefresh] = useState(0);
      const batch = useQuery(needsCatalog ? `view=repositories&page=${repositoryPage}` : null, catalogRefresh);
      const catalog = {
        value: repoOptions.length || batch.value ? { repositories: repoOptions, more: batch.value?.more } : null,
        active: needsCatalog, pendingAccount: !identity.value, page: repositoryPage, more: Boolean(batch.value?.more),
        loading: needsCatalog && !batch.value && !batch.error,
        // 同一页的连续滚动事件只推进一次，避免跳过中间页。
        loadNext: () => setRepositoryPage(current => current === repositoryPage ? current + 1 : current),
        retry: () => setCatalogRefresh(n => n + 1),
        error: batch.error,
      };
      useEffect(() => {
        const names = batch.value?.repositories;
        if (!names) return;
        setRepoOptions(previous => [...new Set([...previous, ...names])]);
      }, [batch.value]);
      const repo = selectedRepos.join(',');
      const params = group => menu === 'inbox' && repo
        ? new URLSearchParams({ repo, group, page: pages[group] || 1 }).toString() : null;
      const tasks = {
        review: useQuery(params('review'), refresh),
        testing: useQuery(params('testing'), refresh),
        created: useQuery(params('created'), refresh),
      };
      const messages = useQuery(menu === 'messages' ? 'view=messages&page=' + messagePage : null, messageRefresh);
      const value = Object.values(tasks).find(query => query.value)?.value;
      const setup = h('p', { className: 'dsh-gitee-empty' }, '请先配置 Gitee 私人令牌。 ',
        h('button', { onClick: () => setMenu('settings') }, '前往设置'));
      const scroller = useRef(null);
      const scroll = useRef(0);
      useEffect(() => {
        if (scroller.current) scroller.current.scrollTop = pull ? 0 : scroll.current;
      }, [pull]);

      return h('section', { className: 'dsh-gitee', ref: scroller },
        h('style', null, css),
        h('div', { className: 'dsh-gitee-inner' },
          h('header', { className: 'dsh-gitee-head' },
            h('h1', null, h(Icon), 'Gitee 工作台'),
            account ? h('span', { className: 'dsh-gitee-meta' }, `@${account}`) : null),
          h('nav', { className: 'dsh-gitee-toolbar', 'aria-label': 'Gitee 菜单' },
            Object.entries({ inbox: '待办', messages: '消息', pulls: 'PR', issues: 'Issue', repos: '仓库', cases: '测试用例', settings: '设置' }).map(([key, label]) =>
              h('button', { key, 'aria-pressed': menu === key, onClick: () => { setMenu(key); setPull(null); } }, label))),
          needsCatalog && identity.value?.configured && !account && h('p', { role: 'status' }, '暂时无法识别账号，本次仓库选择不会保存。'),
          identity.error && h('p', { role: 'alert' }, identity.error, h('button', { onClick: () => setGeneration(n => n + 1) }, '重试')),
          menu === 'cases' ? h(Testcases, { item: caseItem, onSelect: onCases }) : null,
          pull ? h(Pull, { item: pull, onCases, onBack: () => setPull(null) }) : null,
          ['pulls', 'issues'].map(kind => h('div', { key: kind, hidden: Boolean(pull) || menu !== kind },
            h(BrowserList, { key: generation, account, kind, onCases, catalog: kind === 'issues' ? {} : { ...catalog, active: menu === 'pulls' && !pull }, active: menu === kind, onPull: item => {
              scroll.current = scroller.current.scrollTop;
              setPull(item);
            } }))),
          menu === 'repos' && !pull ? h(RepoBrowser, { account, active: menu === 'repos', catalog }) : null,
          menu === 'settings' && !pull ? h(Settings, { onSaved: () => {
            queryCache.clear();
            selectCase(null);
            setGeneration(current => current + 1);
            setRepoOptions([]);
            setRepositoryPage(1);
            setPages({});
            setMessagePage(1);
            setRefresh(current => current + 1);
          } }) : null,
          menu === 'messages' && h(Fragment, null,
            h('div', { className: 'dsh-gitee-toolbar' },
              h('button', { onClick: () => setMessageRefresh(n => n + 1) }, '刷新'),
              h('span', { className: 'dsh-gitee-meta' }, '近 30 天 · 全部仓库 · 全部类型')),
            messages.value?.configured === false ? setup : h(TaskSection, {
              title: '未读消息', query: messages, page: messagePage, change: setMessagePage })),
          h('div', { hidden: Boolean(pull) || menu !== 'inbox' },
            h('div', { className: 'dsh-gitee-toolbar' },
              h(RepoMultiSelect, { catalog: { ...catalog, active: menu === 'inbox' && !pull },
                options: [...new Set([...repoOptions, ...selectedRepos])],
                values: selectedRepos, placeholder: '待办仓库',
                onChange: values => { setSelectedRepos(values); setPages({}); },
              }),
              h('button', { onClick: () => setRefresh(refresh + 1) }, '刷新')),
            catalog.error ? h('p', { role: 'alert' }, catalog.error) : null,
            !repo && repoOptions.length > 0 ? h('p', { className: 'dsh-gitee-empty' }, '请选择仓库查看待办。') : null,
            catalog.value && !repoOptions.length
              ? h('p', { className: 'dsh-gitee-empty' }, '没有可访问的仓库。') : null,
            identity.value?.configured === false || value?.configured === false ? setup : repo && Object.entries(groups).map(([group, title]) =>
              h(TaskSection, { key: group, title, query: tasks[group], page: pages[group] || 1,
                change: next => setPages(previous => ({ ...previous, [group]: next })),
                onPull: item => {
                  scroll.current = scroller.current.scrollTop;
                  setPull(item);
                } })))));
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: id }, Workbench));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id, label: 'Gitee', order: 50,
        }, Icon));
      },
    };
  },
});
