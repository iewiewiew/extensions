/**
 * Agent 工具：`stock_quote` 与 `stock_watchlist`。
 *
 * 不用 `defineTool`：本包以本地目录链接安装，宿主包的 import 解析在这里不保证可用，
 * 而 `tools.register()` 接受的就是同一份纯对象定义（`name/description/parameters/output` 原始 JSON Schema）。
 * @module dsh-stock-market/tools
 */

import { formatPct, formatPrice } from './quote.js';

/** 输出行 schema。 */
const ROW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    code: { type: 'string', description: '代码' },
    name: { type: 'string', description: '名称' },
    market: { type: 'string', description: 'CN / HK / US / PM' },
    price: { type: 'number', description: '现价；停牌或缺失时省略' },
    pct: { type: 'number', description: '涨跌幅百分比数值' },
    change: { type: 'number', description: '涨跌额' },
    unit: { type: 'string', description: '计价单位：CNY / HKD / USD，贵金属为 USD/oz' },
    open: { type: 'number', description: '今开；缺失时省略' },
    high: { type: 'number', description: '当日最高；缺失时省略' },
    low: { type: 'number', description: '当日最低；缺失时省略' },
    prevClose: { type: 'number', description: '昨收；缺失时省略' },
    amplitude: { type: 'number', description: '振幅百分比；缺失时省略' },
    time: { type: 'string', description: '行情时间 HH:MM:SS（北京时间）' },
    stale: { type: 'boolean', description: '是否为过期快照' },
  },
  required: ['code', 'name', 'market'],
};

/** 引用行 schema（未解析成功的代码）。 */
const UNRESOLVED_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    code: { type: 'string' },
    reason: { type: 'string', description: 'no-match / suggest-unavailable 等' },
  },
  required: ['code', 'reason'],
};

/**
 * 行 → 工具输出行。
 * @param {object} row api 的展示行。
 * @returns {object} 工具输出行。
 */
function toOutputRow(row) {
  /** @type {Record<string, unknown>} */
  const out = {
    code: row.symbol,
    name: row.name,
    market: row.marketType,
    unit: row.unit,
    time: row.atText,
  };
  if (row.price !== null) out.price = row.price;
  if (row.pct !== null) out.pct = row.pct;
  if (row.change !== null) out.change = row.change;
  const detail = row.detail ?? {};
  if (typeof detail.open === 'number') out.open = detail.open;
  if (typeof detail.high === 'number') out.high = detail.high;
  if (typeof detail.low === 'number') out.low = detail.low;
  if (typeof detail.prevClose === 'number') out.prevClose = detail.prevClose;
  if (typeof detail.amplitude === 'number') out.amplitude = detail.amplitude;
  if (row.stale === true) out.stale = true;
  return out;
}

/**
 * 输出行 → 等宽文本表。
 * @param {Array<object>} rows 输出行。
 * @param {string} [asOfText] 快照时间说明。
 * @returns {string} 文本。
 */
export function renderTable(rows, asOfText) {
  if (rows.length === 0) return '（没有可用的行情行）';
  const header = ['名称', '代码', '现价', '涨跌幅', '今开', '最高', '最低', '振幅', '单位', '时间'];
  const lines = rows.map((row) => [
    row.name,
    row.code,
    formatPrice(row.price ?? null),
    formatPct(row.pct ?? null),
    row.open === undefined ? '—' : formatPrice(row.open),
    row.high === undefined ? '—' : formatPrice(row.high),
    row.low === undefined ? '—' : formatPrice(row.low),
    row.amplitude === undefined ? '—' : `${row.amplitude.toFixed(2)}%`,
    row.unit ?? '',
    row.time ?? '-',
  ]);
  const widths = header.map((title, index) => Math.max(
    visualWidth(title),
    ...lines.map((line) => visualWidth(line[index]),
    )));
  const pad = (text, width) => `${text}${' '.repeat(Math.max(0, width - visualWidth(text)))}`;
  const body = lines.map((line) => line.map((cell, index) => pad(String(cell), widths[index]).trimEnd()).join('  '));
  const head = header.map((title, index) => pad(title, widths[index]).trimEnd()).join('  ');
  return [head, ...body].join('\n') + (asOfText ? `\n${asOfText}` : '');
}

/**
 * 估算显示宽度（CJK 记两个）。
 * @param {string} text 文本。
 * @returns {number} 宽度。
 */
function visualWidth(text) {
  let width = 0;
  for (const char of String(text)) width += /[\u4e00-\u9fa5\uff00-\uffef]/.test(char) ? 2 : 1;
  return width;
}

/**
 * 构造两个工具定义。
 * @param {{ api: object, maxItems: number }} deps 依赖。
 * @returns {Array<object>} 工具定义。
 */
export function buildTools({ api, maxItems }) {
  const quoteTool = {
    name: 'stock_quote',
    description: `查询 A 股、港股、美股与贵金属的实时行情（东方财富公开接口，非交易时段返回最近快照）。省略 codes 时查询用户的自选股（最多 ${maxItems} 只）；接受代码（600519 / hk00700 / gb_aapl / hf_xau）、中文名或拼音，名称有歧义时返回候选列表而不是任取其一。`,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        codes: {
          type: 'array',
          items: { type: 'string' },
          description: '代码、中文名或拼音；省略则读自选股',
        },
        market: {
          type: 'string',
          enum: ['CN', 'HK', 'US', 'PM'],
          description: '限定市场，用于消歧（例如「平安」在 CN）',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          asOf: { type: 'number', description: '快照的秒级时间戳，0 表示还没有成功取过' },
          rows: { type: 'array', items: ROW_SCHEMA },
          unresolved: { type: 'array', items: UNRESOLVED_SCHEMA },
          error: { type: 'string', description: '上游失败原因；此时 rows 为上次快照' },
        },
        required: ['asOf', 'rows', 'unresolved'],
      },
      render(args, value) {
        const stamp = value.asOf > 0 ? `快照：${new Date(value.asOf).toLocaleTimeString('en-GB', { timeZone: 'Asia/Shanghai', hour12: false })}（北京时间）` : '尚无可用快照';
        const parts = [renderTable(value.rows, stamp)];
        if (value.unresolved.length > 0) {
          parts.push(`未解析：${value.unresolved.map((row) => `${row.code}（${row.reason}）`).join('、')}`);
        }
        if (typeof value.error === 'string') parts.push(`数据源异常：${value.error}（以上为上次快照）`);
        return [{ type: 'text', text: parts.join('\n') }];
      },
    },
    async execute(args, exec) {
      if (exec?.signal?.aborted) throw new Error('cancelled');
      const result = await api.quotesForCodes({ codes: args.codes, market: args.market });
      const value = {
        asOf: result.asOf ?? 0,
        rows: result.rows.map(toOutputRow),
        unresolved: (result.unresolved ?? []).map((row) => ({ code: String(row.code), reason: String(row.reason) })),
      };
      if (typeof result.error === 'string') value.error = result.error;
      return value;
    },
  };

  const watchlistTool = {
    name: 'stock_watchlist',
    description: `读取或修改用户的自选股（当前最多 ${maxItems} 只，与 Chrome / VSCode / IDEA / OpenIDEA 四端共用同一份 JSON 交换格式）。add 需要代码、中文名或拼音；名称命中多条时返回候选，让用户确认后再用 add 指定 quoteId。`,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'add', 'remove'],
          description: 'list 只读；add/remove 会写本机自选文档',
        },
        code: { type: 'string', description: 'action 为 add 时的代码/名称/拼音' },
        quoteId: { type: 'string', description: 'action 为 add 且要指定候选时使用，例如 1.600519' },
        market: { type: 'string', enum: ['CN', 'HK', 'US', 'PM'], description: '限定市场' },
      },
      required: ['action'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { type: 'string' },
          watchlist: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                code: { type: 'string' },
                name: { type: 'string' },
                market: { type: 'string' },
                quoteId: { type: 'string' },
              },
              required: ['code', 'name', 'market'],
            },
          },
          candidates: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                code: { type: 'string' },
                name: { type: 'string' },
                market: { type: 'string' },
                quoteId: { type: 'string' },
              },
              required: ['code', 'name', 'market'],
            },
          },
          message: { type: 'string' },
        },
        required: ['action', 'watchlist'],
      },
      render(_args, value) {
        const text = [];
        text.push(value.watchlist.length === 0 ? '自选为空' : renderWatchlist(value.watchlist));
        if (value.candidates && value.candidates.length > 0) {
          text.push('候选（用 quoteId 指定）：');
          text.push(renderWatchlist(value.candidates, true));
        }
        if (value.message) text.push(value.message);
        return [{ type: 'text', text: text.join('\n') }];
      },
    },
    async execute(args, exec) {
      if (exec?.signal?.aborted) throw new Error('cancelled');
      if (args.action === 'list') {
        const state = api.state();
        return {
          action: 'list',
          watchlist: state.watchlist.map(toWatchItem),
        };
      }
      if (args.action === 'add') {
        if (!args.code && !args.quoteId) throw new Error('add 需要 code');
        const result = await api.add({ keyword: args.code ?? args.quoteId, market: args.market, quoteId: args.quoteId });
        if (result.ambiguous === true) {
          return {
            action: 'add',
            watchlist: result.state.watchlist.map(toWatchItem),
            candidates: result.candidates.map((candidate) => ({
              code: candidate.symbol, name: candidate.name, market: candidate.marketType, quoteId: candidate.quoteId,
            })),
            message: `「${args.code}」命中多条，请用 quoteId 指定要添加的一条`,
          };
        }
        return { action: 'add', watchlist: result.state.watchlist.map(toWatchItem), message: '已添加' };
      }
      if (args.action === 'remove') {
        if (!args.code && !args.quoteId) throw new Error('remove 需要 code 或 quoteId');
        const state = api.state();
        const target = state.watchlist.find((row) => row.quoteId === args.quoteId)
          ?? state.watchlist.find((row) => row.symbol === args.code || row.name === args.code);
        if (target === undefined) throw new Error(`自选里没有「${args.code ?? args.quoteId}」`);
        const result = await api.remove({ quoteId: target.quoteId });
        return { action: 'remove', watchlist: result.state.watchlist.map(toWatchItem), message: `已移除 ${target.name}` };
      }
      throw new Error(`未知 action ${args.action}`);
    },
  };

  return [quoteTool, watchlistTool];
}

/**
 * 自选项 → 工具输出行。
 * @param {object} item 自选项。
 * @returns {object} 输出行。
 */
function toWatchItem(item) {
  /** @type {Record<string, unknown>} */
  const out = { code: item.symbol, name: item.name, market: item.marketType };
  if (typeof item.quoteId === 'string') out.quoteId = item.quoteId;
  return out;
}

/**
 * 自选/候选文本表。
 * @param {Array<object>} rows 行。
 * @param {boolean} [withQuoteId] 是否显示 quoteId。
 * @returns {string} 文本。
 */
function renderWatchlist(rows, withQuoteId = false) {
  return rows.map((row, index) => {
    const suffix = withQuoteId && row.quoteId ? `  ${row.quoteId}` : '';
    return `${String(index + 1).padStart(2)}. ${row.name}（${row.code} · ${row.market}）${suffix}`;
  }).join('\n');
}

/**
 * 注册两个工具。
 * @param {import('@deepseek-ai/cordis').Context} ctx 插件上下文。
 * @param {{ api: object, maxItems: number }} deps 依赖。
 * @returns {void}
 */
export function registerTools(ctx, deps) {
  ctx.inject(['tools'], (host) => {
    host.effect(() => {
      const disposers = buildTools(deps).map((definition) => {
        try {
          return host.tools.register(definition);
        } catch (failure) {
          host.logger?.warn?.(`[dsh-stock-market] tool ${definition.name} failed to register: ${failure}`);
          return () => {};
        }
      });
      return () => { for (const dispose of disposers) dispose(); };
    }, 'dsh-stock-market: tools');
  });
}
