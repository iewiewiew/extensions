/**
 * 股市行情 · DeepSeek Harness 插件（Client 半）。
 *
 * 会话输入框入口（`conversation.input.left`）、行情浮层和设置页（`settings.section`）。
 * 不引构建：本文件就是 `window.__ModuleLoader__.load` 的工厂体，React 从浏览器模块表取。
 * @module dsh-stock-market/client
 */

window.__ModuleLoader__.load({
  id: 'dsh-stock-market',
  factory(require) {
    const React = require('react');
    const { createPortal } = require('react-dom');
    const h = React.createElement;

    /** 与 Host 半共用的一条同源 RPC。 */
    const ROUTE = '/dsh-stock-market/rpc';
    const PANEL_ID = 'dsh-stock-market';
    const MARKETS = ['CN', 'HK', 'US', 'PM'];
    const PREVIEW_SIZE = { width: 236, height: 292 };
    const FLYOUT_SIZE = { width: 268, height: 308 };

    /** 文案。 */
    const COPY = {
      zh: {
        title: '行情',
        menu: '股票',
        close: '关闭行情',
        header: '股市行情',
        refresh: '刷新',
        add: '添加',
        addPlaceholder: '代码 / 名称 / 拼音',
        empty: '自选为空',
        loading: '读取中…',
        updated: '更新',
        stale: '数据源异常，显示上次快照',
        remove: '删除',
        up: '上移',
        down: '下移',
        ambiguous: '命中多条，选一条添加：',
        importJson: '导入',
        exportJson: '导出',
        refreshSeconds: '刷新间隔（秒）',
        defaultMarket: '默认市场',
        save: '保存',
        saved: '已保存',
        count: '自选',
        dataNote: '数据来自东方财富公开接口，非官方承诺；贵金属按原币（美元/盎司）显示，不做元/克折算。',
        unitPm: '美元/盎司',
        noData: '暂无报价',
        open: '今开',
        high: '最高',
        low: '最低',
        prevClose: '昨收',
        amplitude: '振幅',
        amount: '成交额',
        volume: '成交量',
        quoteTime: '行情时间',
        errorTitle: '请求失败',
      },
      en: {
        title: 'Market',
        menu: 'Stocks',
        close: 'Close market quotes',
        header: 'Market',
        refresh: 'Refresh',
        add: 'Add',
        addPlaceholder: 'Code / name / pinyin',
        empty: 'Watchlist is empty',
        loading: 'Loading…',
        updated: 'Updated',
        stale: 'Data source error, showing last snapshot',
        remove: 'Remove',
        up: 'Move up',
        down: 'Move down',
        ambiguous: 'Several matches — pick one:',
        importJson: 'Import',
        exportJson: 'Export',
        refreshSeconds: 'Refresh interval (s)',
        defaultMarket: 'Default market',
        save: 'Save',
        saved: 'Saved',
        count: 'Watchlist',
        dataNote: 'Quotes come from Eastmoney public endpoints (unofficial). Precious metals stay in USD/oz — no CNY/g conversion.',
        unitPm: 'USD/oz',
        noData: 'no quote',
        open: 'Open',
        high: 'High',
        low: 'Low',
        prevClose: 'Prev close',
        amplitude: 'Amplitude',
        amount: 'Turnover',
        volume: 'Volume',
        quoteTime: 'Quote time',
        errorTitle: 'Request failed',
      },
    };

    /** 样式：一律走宿主 token（带字面兜底，token 改名只降级不破图）。 */
    const CSS = `
.stk-flyout,.stk-preview{position:fixed;z-index:100;box-sizing:border-box;background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-text-primary,CanvasText);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3))}
.stk-flyout{display:flex;flex-direction:column;overflow:hidden;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.14)}
.stk-launch.stk-icon{width:28px;height:28px;border-radius:6px}
.stk-preview{overflow:auto;overscroll-behavior:contain;padding:5px;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.13);font-size:11.5px}
.stk-preview .stk-row{padding:4px 5px}
.stk-preview .stk-price{display:grid;grid-template-columns:auto auto;gap:6px}
.stk-flyout-head{display:flex;flex-shrink:0;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px 3px}
.stk-flyout-head strong{font-size:12px;font-weight:600}
.stk-panel{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow:hidden;font-size:11.5px;color:var(--dsw-alias-text-primary,inherit);box-sizing:border-box}
.stk-panel .stk-add{padding:4px 7px 6px;gap:4px;flex-wrap:nowrap;flex-shrink:0}
.stk-panel .stk-input{flex:1 1 0;height:24px;box-sizing:border-box;background:var(--dsw-alias-surface-overlay1,rgba(127,127,127,.05));padding:4px 7px;font-size:11.5px}
.stk-panel .stk-select,.stk-panel .stk-add .stk-btn{height:24px;box-sizing:border-box;font-size:11.5px}
.stk-panel .stk-add .stk-btn{background:var(--dsw-alias-text-primary,CanvasText);color:var(--dsw-alias-bg-base,Canvas);border-color:transparent;font-weight:500}
.stk-panel .stk-add .stk-btn:disabled{opacity:.35}
.stk-list{display:flex;flex-direction:column;gap:1px;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:2px 4px 4px;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.15))}
.stk-panel .stk-row{flex-shrink:0;padding:3px 4px;gap:4px}
.stk-panel .stk-row+.stk-row{border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.12));border-radius:0}
.stk-panel .stk-price{font-size:11.5px;line-height:16px}
.stk-panel .stk-name strong{font-size:11.5px;line-height:16px}
.stk-panel .stk-code{font-size:9.5px;line-height:14px}
.stk-panel .stk-toolbar{padding:4px 7px;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.15));justify-content:space-between;gap:5px;flex-shrink:0}
.stk-panel .stk-meta{gap:4px;font-size:9.5px;flex-wrap:wrap}
.stk-panel .stk-io{gap:3px}
.stk-panel .stk-toolbar .stk-btn{border:0;background:transparent;padding:2px 4px;font-size:11px}
.stk-panel .stk-toolbar .stk-btn:hover{background:var(--dsw-alias-surface-overlay2,rgba(127,127,127,.12))}
.stk-panel .stk-actions{gap:1px;color:var(--dsw-alias-text-secondary,color-mix(in srgb,currentColor 55%,transparent));align-items:center}
.stk-panel .stk-actions .stk-icon,.stk-flyout-head .stk-icon{padding:0;flex:0 0 22px;width:22px;height:22px;border-radius:5px}
.stk-panel .stk-actions .stk-icon svg,.stk-flyout-head .stk-icon svg{width:14px;height:14px;display:block}
.stk-panel .stk-actions .stk-icon:disabled{opacity:.22;cursor:default}
.stk-panel .stk-actions .stk-remove:hover{color:#e5484d}
.stk-panel .stk-error,.stk-panel>.stk-meta{padding:4px 12px}
.stk-panel .stk-cands{margin:0 12px 8px;max-height:100px;overflow:auto;flex-shrink:0}
.stk-quote{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center;min-width:0}
.stk-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.stk-meta{color:var(--dsw-alias-text-secondary,color-mix(in srgb,currentColor 55%,transparent));font-size:12px;display:flex;gap:8px;align-items:center}
.stk-btn{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-surface-overlay1,transparent);color:inherit;border-radius:6px;padding:2px 7px;font:inherit;font-size:11.5px;line-height:18px;cursor:pointer}
.stk-btn:hover{background:var(--dsw-alias-surface-overlay2,rgba(127,127,127,.12))}
.stk-btn:disabled{opacity:.5;cursor:default}
.stk-add{display:flex;gap:6px;flex-wrap:wrap}
.stk-input{flex:1 1 140px;min-width:0;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:transparent;color:inherit;border-radius:6px;padding:4px 8px;font:inherit;font-size:12px}
.stk-select{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:transparent;color:inherit;border-radius:6px;padding:4px 6px;font:inherit;font-size:12px}
.stk-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center;border-radius:6px;cursor:default}
.stk-row:hover{background:var(--dsw-alias-surface-overlay1,rgba(127,127,127,.10))}
.stk-name{display:flex;flex-direction:column;min-width:0}
.stk-name strong{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stk-code{font-size:11px;color:var(--dsw-alias-text-secondary,color-mix(in srgb,currentColor 55%,transparent));font-variant-numeric:tabular-nums}
.stk-price{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.stk-up{color:#e5484d}.stk-down{color:#30a46c}.stk-flat{opacity:.8}
.stk-actions{display:flex;gap:2px}
.stk-icon{width:20px;height:20px;display:grid;place-items:center;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer;font-size:12px;line-height:1}
.stk-icon:hover{background:var(--dsw-alias-surface-overlay2,rgba(127,127,127,.18))}
.stk-empty{color:var(--dsw-alias-text-secondary,color-mix(in srgb,currentColor 55%,transparent));padding:12px 6px;text-align:center}
.stk-cands{display:flex;flex-direction:column;gap:4px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:8px;padding:6px}
.stk-settings{display:flex;flex-direction:column;gap:12px;padding:12px 16px;font-size:13px;color:var(--dsw-alias-text-primary,inherit);max-width:560px}
.stk-settings-row{display:flex;align-items:center;gap:10px;justify-content:space-between}
.stk-settings-row label{color:var(--dsw-alias-text-secondary,color-mix(in srgb,currentColor 55%,transparent))}
.stk-note{font-size:12px;color:var(--dsw-alias-text-secondary,color-mix(in srgb,currentColor 55%,transparent));line-height:1.6}
.stk-error{color:#e5484d;font-size:12px}
.stk-io{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--dsw-alias-text-secondary,color-mix(in srgb,currentColor 55%,transparent))}
.stk-hover{position:fixed;z-index:61;pointer-events:none;background:var(--dsw-alias-tooltip-bg,#2b2d31);color:var(--dsw-alias-tooltip-label,#f5f5f7);border:0;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.26);padding:7px 9px;display:flex;flex-direction:column;gap:3px;font-size:11.5px;line-height:15px}
.stk-hover{box-sizing:border-box}
.stk-tip-unit{font-size:10px;font-weight:400;color:color-mix(in srgb,var(--dsw-alias-tooltip-label,#f5f5f7) 58%,transparent);margin-right:4px}
.stk-tip-head{display:flex;justify-content:space-between;align-items:baseline;gap:6px;font-size:11px}
.stk-tip-head>.stk-tip-v{flex-shrink:0;white-space:nowrap}
.stk-tip-title{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.stk-tip-grid{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:2px 8px;font-variant-numeric:tabular-nums;font-size:11px}
.stk-tip-k{font-size:11px;color:color-mix(in srgb,var(--dsw-alias-tooltip-label,#f5f5f7) 55%,transparent)}
.stk-tip-v{text-align:right;font-variant-numeric:tabular-nums}
.stk-hover .stk-up{color:#ff9a9a}
.stk-hover .stk-down{color:#66d99a}
.stk-hover .stk-flat{color:inherit}
`;

    /**
     * 当前界面语言。
     * @param {object} ctx 客户端上下文。
     * @returns {'zh' | 'en'} 语言。
     */
    function makeLang(ctx) {
      return () => {
        try {
          const active = ctx.get('locale')?.getSnapshot?.()?.active;
          if (typeof active === 'string' && active.toLowerCase().startsWith('en')) return 'en';
        } catch {
          // locale 服务不可用时退回中文。
        }
        return 'zh';
      };
    }

    /**
     * RPC 调用。
     * @param {string} method 方法名。
     * @param {object} [params] 参数。
     * @returns {Promise<any>} 结果。
     */
    async function rpc(method, params = {}) {
      const response = await fetch(ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ method, params }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.ok !== true) {
        const error = payload?.error;
        throw new Error(error?.message ?? error?.code ?? `HTTP ${response.status}`);
      }
      return payload.value;
    }

    /**
     * 详情数值文本（悬浮卡片里用，缺值与价格文本分开处理）。
     * @param {number | null} value 数值。
     * @returns {string} 文本。
     */
    function hPrice(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—';
      return Math.abs(value) >= 10 ? value.toFixed(2) : value.toFixed(3);
    }

    /**
     * 详情百分比文本。
     * @param {number | null} value 百分比。
     * @returns {string} 文本。
     */
    function hPct(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return '—';
      return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
    }

    /**
     * 万/亿自适应文本。
     * @param {number | null} value 数值。
     * @returns {string} 文本。
     */
    function hLarge(value) {
      if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return '—';
      if (value >= 1e8) return `${(value / 1e8).toFixed(2)} 亿`;
      if (value >= 1e4) return `${(value / 1e4).toFixed(2)} 万`;
      return String(Math.round(value));
    }

    /**
     * 悬停详情卡：定位在行下方（下方放不下就翻到上方），不拦截鼠标。
     * @param {{ hover: { row: object, rect: object }, t: Function }} props 属性。
     * @returns {object} React 元素。
     */
    function HoverCard({ hover, t, beside = false }) {
      const { row, rect } = hover;
      const height = 132;
      const viewW = typeof window === 'undefined' ? 1200 : window.innerWidth;
      const width = Math.min(240, Math.max(0, viewW - 16));
      const viewH = typeof window === 'undefined' ? 800 : window.innerHeight;
      let left = Math.max(8, Math.min(rect.left, viewW - width - 8));
      const below = rect.bottom + 8;
      let top = below + height > viewH - 8 ? Math.max(8, rect.top - height - 8) : below;
      if (beside && (rect.right + width + 16 <= viewW || rect.left >= width + 16)) {
        left = rect.right + width + 16 <= viewW ? rect.right + 8 : rect.left - width - 8;
        top = Math.max(8, Math.min(rect.top, viewH - height - 8));
      }
      const unit = row.unit === 'CNY/g' ? '元/克' : row.marketType === 'PM' ? t('unitPm') : row.unit;
      const detail = row.detail ?? {};
      const extra = detail.amount !== null && detail.amount !== undefined
        ? [t('amount'), hLarge(detail.amount)]
        : [t('volume'), hLarge(detail.volume)];
      return h('div', {
        className: 'stk-hover', role: 'tooltip',
        style: { width, left: `${left}px`, top: `${top}px`, ...(beside ? { zIndex: 101 } : {}) },
      },
        h('div', { className: 'stk-tip-head' },
          h('span', { className: 'stk-tip-title', title: `${unit ?? ''} ${row.name} · ${row.symbol}`.trim() },
            unit && h('span', { className: 'stk-tip-unit' }, unit),
            `${row.name} · ${row.symbol}`),
          h('span', { className: `stk-tip-v ${quoteTone(row)}` }, `${row.priceText} ${row.pctText}`)),
        h('div', { className: 'stk-tip-grid' },
          h('span', { className: 'stk-tip-k' }, t('open')), h('span', { className: 'stk-tip-v' }, hPrice(detail.open)),
          h('span', { className: 'stk-tip-k' }, t('high')), h('span', { className: 'stk-tip-v' }, hPrice(detail.high)),
          h('span', { className: 'stk-tip-k' }, t('low')), h('span', { className: 'stk-tip-v' }, hPrice(detail.low)),
          h('span', { className: 'stk-tip-k' }, t('prevClose')), h('span', { className: 'stk-tip-v' }, hPrice(detail.prevClose)),
          h('span', { className: 'stk-tip-k' }, t('amplitude')), h('span', { className: 'stk-tip-v' }, hPct(detail.amplitude)),
          h('span', { className: 'stk-tip-k' }, extra[0]), h('span', { className: 'stk-tip-v' }, extra[1]),
          h('span', { className: 'stk-tip-k' }, t('quoteTime')), h('span', { className: 'stk-tip-v' }, row.atText)));
    }

    function quoteTone(row) {
      if (row.direction === 'up') return 'stk-up';
      if (row.direction === 'down') return 'stk-down';
      return 'stk-flat';
    }

    function QuotePrices({ row, pctText = row.pctText }) {
      return h('div', { className: 'stk-price' },
        h('div', null, row.priceText),
        h('div', { className: quoteTone(row) }, pctText));
    }

    function ActionIcon({ action }) {
      const paths = {
        up: 'M4 10l4-4 4 4',
        down: 'M4 6l4 4 4-4',
        close: 'M5 5l6 6M11 5l-6 6',
      };
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      }, h('path', { d: paths[action] }));
    }

    /**
     * 一行行情。
     * @param {object} props 行属性。
     * @returns {object} React 元素。
     */
    function Row(props) {
      const { row, t, index, total, onRemove, onMove, onHover, onLeave } = props;
      return h('div', { className: 'stk-row' },
        h('div', {
          className: 'stk-quote', tabIndex: 0,
          'aria-label': `${row.name} ${row.priceText} ${row.pctText}`,
          onMouseEnter: (event) => onHover(row, event, true),
          onMouseLeave: onLeave,
          onFocus: (event) => onHover(row, event),
          onBlur: onLeave,
        },
          h('div', { className: 'stk-name' },
            h('strong', null, row.name),
            h('span', { className: 'stk-code' }, `${row.marketType} ${row.symbol}${row.marketType === 'PM' ? ` · ${row.unit === 'CNY/g' ? '元/克' : t('unitPm')}` : ''}`)),
          h(QuotePrices, { row, pctText: row.pctText === '-' ? t('noData') : row.pctText })),
        h('div', { className: 'stk-actions', onMouseEnter: onLeave },
          h('button', {
            type: 'button', className: 'stk-icon', title: t('up'), 'aria-label': `${t('up')} ${row.name}`,
            disabled: index === 0,
            onClick: (event) => { event.stopPropagation(); onMove(row, 'up'); },
          }, h(ActionIcon, { action: 'up' })),
          h('button', {
            type: 'button', className: 'stk-icon', title: t('down'), 'aria-label': `${t('down')} ${row.name}`,
            disabled: index === total - 1,
            onClick: (event) => { event.stopPropagation(); onMove(row, 'down'); },
          }, h(ActionIcon, { action: 'down' })),
          h('button', {
            type: 'button', className: 'stk-icon stk-remove', title: t('remove'), 'aria-label': `${t('remove')} ${row.name}`,
            onClick: (event) => { event.stopPropagation(); onRemove(row); },
          }, h(ActionIcon, { action: 'close' }))));
    }

    function useQuoteDetails() {
      const [hover, setHover] = React.useState(null);
      const hoverTimer = React.useRef(null);
      React.useEffect(() => () => clearTimeout(hoverTimer.current), []);

      const hideDetails = () => {
        clearTimeout(hoverTimer.current);
        setHover(null);
      };

      const showDetails = (row, event, delayed = false) => {
        hideDetails();
        const rect = event.currentTarget.getBoundingClientRect();
        const show = () => setHover({ row, rect });
        if (delayed) hoverTimer.current = setTimeout(show, 350);
        else show();
      };

      return { hover, showDetails, hideDetails };
    }

    /**
     * 行情面板。
     * @param {{ t: Function }} props 注入属性。
     * @returns {object} React 元素。
     */
    function QuotePanel(props) {
      const t = props.t;
      const [state, setState] = React.useState(null);
      const [rows, setRows] = React.useState([]);
      const [meta, setMeta] = React.useState({ asOf: 0, stale: false });
      const [error, setError] = React.useState('');
      const [loading, setLoading] = React.useState(true);
      const [keyword, setKeyword] = React.useState('');
      const [market, setMarket] = React.useState('CN');
      const [candidates, setCandidates] = React.useState([]);
      const [busy, setBusy] = React.useState(false);

      const { hover, showDetails, hideDetails } = useQuoteDetails();

      const load = React.useCallback(async (force) => {
        try {
          const nextState = await rpc('state');
          const quotes = await rpc('quotes', { force: force === true });
          setState(nextState);
          setRows(quotes.rows);
          setMeta({ asOf: quotes.asOf, stale: quotes.stale === true });
          setError('');
          setMarket(nextState.options?.defaultMarket ?? 'CN');
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure));
        } finally {
          setLoading(false);
        }
      }, []);

      React.useEffect(() => { load(false); }, [load]);

      React.useEffect(() => {
        const seconds = Math.max(5, Math.min(300, Number(state?.options?.refreshSeconds) || 15));
        const open = state?.session?.anyOpen !== false;
        const interval = open ? seconds : 60;
        const tick = () => {
          if (document.visibilityState === 'hidden') return;
          load(false);
        };
        const timer = setInterval(tick, interval * 1000);
        const onVisible = () => { if (document.visibilityState === 'visible') load(false); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
          clearInterval(timer);
          document.removeEventListener('visibilitychange', onVisible);
        };
      }, [state?.options?.refreshSeconds, state?.session?.anyOpen, load]);

      const add = async (quoteId) => {
        if (busy) return;
        setBusy(true);
        try {
          const result = await rpc('add', quoteId ? { keyword: keyword, market, quoteId } : { keyword, market });
          if (result.ambiguous === true) {
            setCandidates(result.candidates);
          } else {
            setCandidates([]);
            setKeyword('');
            await load(false);
          }
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure));
        } finally {
          setBusy(false);
        }
      };

      const updateWatchlist = async (method, params) => {
        try {
          await rpc(method, params);
          await load(false);
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure));
        }
      };

      const remove = (row) => updateWatchlist('remove', { quoteId: row.quoteId });
      const move = (row, direction) => updateWatchlist('move', { quoteId: row.quoteId, direction });

      const exportJson = async () => {
        try {
          const payload = await rpc('export');
          const text = JSON.stringify(payload, null, 2);
          const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = 'stock-market-watchlist.json';
          anchor.click();
          URL.revokeObjectURL(url);
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure));
        }
      };

      const importJson = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json,.json';
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file) return;
          file.text().then((text) => rpc('import', { text })).then(() => load(false)).catch((failure) => setError(failure instanceof Error ? failure.message : String(failure)));
        };
        input.click();
      };

      const updated = meta.asOf > 0
        ? `${t('updated')} ${new Date(meta.asOf).toLocaleTimeString('en-GB', { timeZone: 'Asia/Shanghai', hour12: false })}`
        : t('loading');

      return h('div', {
        className: 'stk-panel',
        onScrollCapture: hideDetails,
      },
        h('div', { className: 'stk-add' },
          h('input', {
            className: 'stk-input', value: keyword, placeholder: t('addPlaceholder'),
            onChange: (event) => setKeyword(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter') add(null); },
          }),
          h('select', {
            className: 'stk-select', value: market,
            onChange: (event) => setMarket(event.target.value),
          }, MARKETS.map((value) => h('option', { key: value, value }, value))),
          h('button', { type: 'button', className: 'stk-btn', onClick: () => add(null), disabled: busy || !keyword.trim() }, t('add'))),
        candidates.length > 0
          ? h('div', { className: 'stk-cands' },
            h('div', { className: 'stk-meta' }, t('ambiguous')),
            candidates.map((candidate) => h('button', {
              key: candidate.quoteId ?? `${candidate.marketType}:${candidate.symbol}`,
              type: 'button', className: 'stk-btn', onClick: () => add(candidate.quoteId),
            }, `${candidate.name} · ${candidate.symbol} · ${candidate.marketType}`)))
          : null,
        error ? h('div', { className: 'stk-error' }, `${t('errorTitle')}: ${error}`) : null,
        meta.stale ? h('div', { className: 'stk-meta' }, t('stale')) : null,
        h('div', { className: 'stk-list' },
          rows.length === 0
            ? h('div', { className: 'stk-empty' }, loading ? t('loading') : t('empty'))
            : rows.map((row, index) => h(Row, {
              key: row.quoteId, row, t, index, total: rows.length,
              onRemove: remove, onMove: move,
              onHover: showDetails, onLeave: hideDetails,
            }))),
        h('div', { className: 'stk-toolbar' },
          h('div', { className: 'stk-meta' },
            h('span', null, updated),
            h('span', null, `${rows.length}/${state?.maxItems ?? 20}`)),
          h('div', { className: 'stk-io' },
            h('button', { type: 'button', className: 'stk-btn', onClick: () => load(true), disabled: loading }, t('refresh')),
            h('button', { type: 'button', className: 'stk-btn', onClick: importJson }, t('importJson')),
            h('button', { type: 'button', className: 'stk-btn', onClick: exportJson }, t('exportJson')))),
        hover !== null ? h(HoverCard, { hover, t }) : null);
    }

    /**
     * 设置页。
     * @param {{ t: Function }} props 注入属性。
     * @returns {object} React 元素。
     */
    function SettingsSection(props) {
      const t = props.t;
      const [options, setOptions] = React.useState({ refreshSeconds: 15, defaultMarket: 'CN' });
      const [watchlist, setWatchlist] = React.useState([]);
      const [message, setMessage] = React.useState('');
      const [error, setError] = React.useState('');

      React.useEffect(() => {
        rpc('state').then((state) => {
          setOptions(state.options);
          setWatchlist(state.watchlist);
        }).catch((failure) => setError(failure instanceof Error ? failure.message : String(failure)));
      }, []);

      const save = async () => {
        try {
          const result = await rpc('setOptions', options);
          setOptions(result.options);
          setMessage(t('saved'));
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure));
        }
      };

      return h('div', { className: 'stk-settings' },
        h('style', { key: 'css' }, CSS),
        h('div', { className: 'stk-settings-row' },
          h('label', null, t('refreshSeconds')),
          h('input', {
            className: 'stk-select', type: 'number', min: 5, max: 300, step: 5, value: options.refreshSeconds,
            onChange: (event) => setOptions({ ...options, refreshSeconds: Number(event.target.value) }),
          })),
        h('div', { className: 'stk-settings-row' },
          h('label', null, t('defaultMarket')),
          h('select', {
            className: 'stk-select', value: options.defaultMarket,
            onChange: (event) => setOptions({ ...options, defaultMarket: event.target.value }),
          }, MARKETS.map((value) => h('option', { key: value, value }, value)))),
        h('div', { className: 'stk-settings-row' },
          h('label', null, `${t('count')} ${watchlist.length}`),
          h('button', { type: 'button', className: 'stk-btn', onClick: save }, t('save'))),
        message ? h('div', { className: 'stk-note' }, message) : null,
        error ? h('div', { className: 'stk-error' }, error) : null,
        h('div', { className: 'stk-note' }, t('dataNote')));
    }

    function StocksIcon({ size = 16 }) {
      return h('svg', {
        viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      }, h('path', { d: 'M2.5 2.5v11h11M4.5 10.5l3.1-3.3 2.1 1.5 3.8-4.9' }));
    }

    function QuotePreview({ t, position, onPointerEnter, onPointerLeave }) {
      const [result, setResult] = React.useState(null);
      const { hover, showDetails, hideDetails } = useQuoteDetails();
      React.useEffect(() => {
        let active = true;
        rpc('quotes').then(({ rows, stale }) => {
          if (active) setResult({ rows: rows ?? [], stale });
        }).catch(() => {
          if (active) setResult({ rows: [], failed: true });
        });
        return () => { active = false; };
      }, []);

      return h('div', { className: 'stk-preview', role: 'region', 'aria-label': t('header'), style: position, onPointerEnter,
        onPointerLeave: () => { hideDetails(); onPointerLeave(); },
        onScroll: hideDetails,
      },
        result?.rows.length
          ? result.rows.map((row) => h('div', {
            className: 'stk-row', key: row.quoteId,
            onMouseEnter: (event) => showDetails(row, event, true),
            onMouseLeave: hideDetails,
          },
            h('span', { className: 'stk-name' }, h('strong', null, row.name)),
            h(QuotePrices, { row })))
          : h('div', { className: 'stk-empty' }, !result ? t('loading') : result.failed ? t('errorTitle') : t('empty')),
        result?.stale && h('div', { className: 'stk-meta' }, t('stale')),
        hover && createPortal(h(HoverCard, { hover, t, beside: true }), document.body));
    }

    function QuoteFlyout({ t, position, close, trigger }) {
      const popup = React.useRef(null);
      const closeButton = React.useRef(null);
      React.useEffect(() => { closeButton.current?.focus(); }, []);
      React.useEffect(() => {
        const dismissOutside = (event) => {
          const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
          if (path.includes(popup.current) || path.includes(trigger.current)) return;
          const insidePopup = typeof popup.current?.contains === 'function' && popup.current.contains(event.target);
          const insideTrigger = typeof trigger.current?.contains === 'function' && trigger.current.contains(event.target);
          if (insidePopup || insideTrigger) return;
          close(false);
        };
        document.addEventListener('pointerdown', dismissOutside, true);
        document.addEventListener('mousedown', dismissOutside, true);
        return () => {
          document.removeEventListener('pointerdown', dismissOutside, true);
          document.removeEventListener('mousedown', dismissOutside, true);
        };
      }, [close, trigger]);
      return h('aside', {
        ref: popup, className: 'stk-flyout', role: 'dialog', 'aria-label': t('header'), style: position,
        onKeyDown: (event) => {
          if (event.key === 'Escape' && !event.defaultPrevented) {
            event.stopPropagation();
            close();
          }
        },
      },
        h('div', { className: 'stk-flyout-head' },
          h('strong', null, t('header')),
          h('button', {
            type: 'button', className: 'stk-icon', ref: closeButton,
            'aria-label': t('close'), title: t('close'), onClick: () => close(),
          }, h(ActionIcon, { action: 'close' }))),
        h(QuotePanel, { t }));
    }

    function ComposerStocks({ t }) {
      const button = React.useRef(null);
      const dismissTimer = React.useRef(null);
      const [open, setOpen] = React.useState(false);
      const [hover, setHover] = React.useState(false);
      const [anchor, setAnchor] = React.useState(null);
      const measure = () => {
        if (button.current) setAnchor(button.current.getBoundingClientRect());
      };

      React.useEffect(() => {
        if (!open && !hover) return;
        window.addEventListener('resize', measure);
        window.addEventListener('scroll', measure, true);
        return () => {
          window.removeEventListener('resize', measure);
          window.removeEventListener('scroll', measure, true);
        };
      }, [open, hover]);

      const keepPreview = () => clearTimeout(dismissTimer.current);
      const dismissPreview = () => {
        keepPreview();
        dismissTimer.current = setTimeout(() => setHover(false), 200);
      };
      React.useEffect(() => () => clearTimeout(dismissTimer.current), []);

      const close = (restoreFocus = true) => {
        keepPreview();
        setOpen(false);
        setHover(false);
        if (restoreFocus) button.current?.focus();
      };
      const preview = () => {
        if (open) return;
        keepPreview();
        measure();
        setHover(true);
      };
      let panel = null;
      if (anchor && (open || hover)) {
        const above = anchor.top - 8;
        const below = window.innerHeight - anchor.bottom - 8;
        const size = open ? FLYOUT_SIZE : PREVIEW_SIZE;
        const width = Math.min(size.width, window.innerWidth - 16);
        const showAbove = above >= size.height || above >= below;
        const position = {
          width,
          left: Math.max(8, Math.min(anchor.right, window.innerWidth - 8) - width),
          maxHeight: Math.max(0, Math.min(size.height, (showAbove ? above : below) - 8)),
          ...(showAbove ? { bottom: window.innerHeight - anchor.top + 8 } : { top: anchor.bottom + 8 }),
        };
        const content = open
          ? h(QuoteFlyout, { t, position, close, trigger: button })
          : h(QuotePreview, { t, position, onPointerEnter: keepPreview, onPointerLeave: dismissPreview });
        panel = createPortal(content, document.body);
      }

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('button', {
          type: 'button', className: 'stk-launch stk-icon', ref: button,
          'aria-label': t('menu'), 'aria-haspopup': 'dialog', 'aria-expanded': open,
          onPointerEnter: preview, onPointerLeave: dismissPreview,
          onClick: () => {
            keepPreview();
            measure();
            setHover(false);
            setOpen(!open);
          },
          onKeyDown: (event) => {
            if (event.key === 'Escape' && (open || hover)) {
              event.stopPropagation();
              close();
            }
          },
        }, h(StocksIcon, null)),
        panel);
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const lang = makeLang(ctx);
        const t = (key) => (COPY[lang()] ?? COPY.zh)[key] ?? key;
        const inject = () => ({ t });

        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: PANEL_ID, order: -20, inject,
        }, ComposerStocks));

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: PANEL_ID, order: 40, label: t('title'), inject,
        }, SettingsSection));
      },
    };
  },
});
