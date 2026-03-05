/**
 * 同源路由：GET 视图分派 + POST 写动作 + 响应缓存/单飞/失效。
 * 只有这一条 `/api/dsh-gitee/workbench` 路由，页面与写操作都从这里过。
 */
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createGitee, GiteeError, isRepo, refNameError } from './gitee.js';
import { createSession } from './session.js';
import {
  readToken, removeToken, writeToken,
} from './credentials.js';

const PULL_STATES = new Set(['open', 'merged', 'closed', 'all']);
const ISSUE_STATES = new Set(['open', 'progressing', 'closed', 'rejected', 'all']);
const PULL_FILTERS = ['all', 'created', 'testing', 'review'];
/** 列表与待办的响应缓存：手动刷新（fresh=1）绕过，POST 写操作全部作废。 */
const RESPONSE_TTL = 60_000;
const DEFAULT_CONFIG = {
  responseTtlMs: RESPONSE_TTL,
  maxResponseEntries: 100,
  requestTimeoutMs: 10_000,
};

/** 图标只从包里的 icons/ 目录取，页面与插件清单共用同一份。 */
const ICON_SVG = readFileSync(new URL('../icons/gitee.svg', import.meta.url), 'utf8');

/** 与 @deepseek-ai/dsh-credentials 的 API key 校验保持一致：可打印 ASCII、不含空格。 */
const LEGAL_TOKEN = /^[\x21-\x7E]+$/;

/**
 * 插件行配置的运行时规范化。这里不导出 Host 的 `Config` schema：
 * 本包以本地目录链接安装，直接 import 宿主的 schemastery 在链接场景下不保证可解析。
 * 配置仍可通过 cordis.patch.yml 的 `config` 覆盖，值在这里统一夹到安全范围。
 */
function normalizeConfig(config = {}) {
  const integer = (value, fallback, min, max) => {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  };
  return {
    responseTtlMs: integer(config.responseTtlMs, DEFAULT_CONFIG.responseTtlMs, 1_000, 300_000),
    maxResponseEntries: integer(config.maxResponseEntries, DEFAULT_CONFIG.maxResponseEntries, 10, 1_000),
    requestTimeoutMs: integer(config.requestTimeoutMs, DEFAULT_CONFIG.requestTimeoutMs, 1_000, 60_000),
  };
}

/** 浏览器跨站 POST 会带 Origin；没有 Origin 的只可能是同源脚本或本机命令行。 */
function isSameOrigin(request) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (site === 'cross-site') return false;
  if (!origin) return true;
  try {
    const host = request.headers.get('host');
    if (host) return new URL(origin).host === host;
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/** 保存令牌前先拿它打一次 /user：存进去的一定是能用的。 */
async function verifyToken(token, settings) {
  const gitee = createGitee({
    token, repositories: [], timeoutMs: settings.requestTimeoutMs,
  });
  try {
    return await gitee.whoami();
  } catch (error) {
    const known = error instanceof GiteeError;
    throw new GiteeError(
      `令牌验证失败：${known ? error.message : '无法连接 Gitee。'}`,
      known ? error.status : 502,
    );
  }
}

// 只清理插件状态和用例设置，保留输出目录、历史索引及生成文件。
async function clearLocalSettings(ctx, directory) {
  const config = join(directory, 'testcase.json');
  const raw = await readFile(config, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  let credential;
  try { credential = raw && JSON.parse(raw)?.credential; } catch { /* 损坏的配置也要清理 */ }
  if (/^gitee\/model-[a-f0-9-]{36}$/i.test(credential)) {
    await ctx.get('credentials').deleteRecord(credential);
  }
  for (const path of [config, join(directory, 'state.json')]) {
    try { await unlink(path); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

async function handlePost(ctx, settings, request, invalidate, jobs, testcase, directory) {
  if (!isSameOrigin(request)) throw new GiteeError('跨站请求被拒绝。', 403);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new GiteeError('请求体不是合法 JSON。', 400);
  if (typeof body.action === 'string' && body.action.startsWith('case.')) {
    return testcase(body);
  }
  if (body.action === 'token') {
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!LEGAL_TOKEN.test(token)) {
      throw new GiteeError('令牌格式不正确：不能为空，也不能包含空格或非 ASCII 字符。', 400);
    }
    const account = await verifyToken(token, settings);
    await writeToken(ctx, token);
    await invalidate(true);
    return { ok: true, configured: true, account };
  }
  if (body.action === 'logout') {
    if (directory) {
      try { await clearLocalSettings(ctx, directory); }
      catch { throw new GiteeError('清理本地配置失败，请检查文件权限和凭据服务后重试。', 500); }
    }
    await removeToken(ctx);
    await invalidate(true);
    return { ok: true, configured: false };
  }
  if (body.action === 'quick.step') {
    const token = await readToken(ctx);
    if (!token) throw new GiteeError('请先保存私人令牌。', 401);
    if (!/^[a-f0-9-]{36}$/.test(body.id)) throw new GiteeError('任务编号无效。', 400);
    const key = createHash('sha256').update(token).digest('hex') + body.id;
    let job = jobs.get(key);
    if (!job) {
      if (body.resume) throw new GiteeError('任务已失效，请到 Gitee 核对分支。', 409);
      const input = {};
      for (const field of ['repo', 'name', 'refs', 'base', 'path', 'content', 'message', 'title', 'body']) {
        const value = body[field];
        if (typeof value !== 'string' || (field !== 'body' && !value.trim()) || value.length > 65536)
          throw new GiteeError('请填写完整的分支、文件及 PR 信息。', 400);
        input[field] = ['content', 'body'].includes(field) ? value : value.trim();
      }
      const { repo, name, refs, base, path } = input;
      if (!isRepo(repo) || [name, refs, base].some(ref => refNameError(ref)) || [refs, base].includes(name))
        throw new GiteeError('仓库或分支无效，新分支不能与基准或目标分支同名。', 400);
      if (/[\\\x00-\x1f]/.test(path) || path.split('/').some(part => !part || ['.', '..', '.git'].includes(part.toLowerCase())))
        throw new GiteeError('文件路径无效。', 400);
      job = { input };
      jobs.set(key, job);
      while (jobs.size > 32) jobs.delete(jobs.keys().next().value);
    }
    if (job.busy) throw new GiteeError('任务正在执行，请勿重复提交。', 409);
    job.busy = true;
    try {
      if (body.sha && body.sha === job.pendingSha) job.approvedSha = body.sha;
      const result = await createGitee({ token, timeoutMs: settings.requestTimeoutMs }).quickStep(job, request.signal);
      invalidate();
      return result;
    } finally {
      job.busy = false;
    }
  }
  if (body.action === 'branch.create' || body.action === 'tag.create') {
    const token = await readToken(ctx);
    if (!token) throw new GiteeError('请先保存私人令牌。', 401);
    const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
    if (!isRepo(repo)) throw new GiteeError('仓库无效。', 400);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const refs = typeof body.refs === 'string' ? body.refs.trim() : '';
    const gitee = createGitee({
      token, repositories: [], timeoutMs: settings.requestTimeoutMs,
    });
    // 页面已做过一轮确认；这里再校验一次引用名，然后才真正写 Gitee。
    const result = body.action === 'branch.create'
      ? await gitee.createBranch(repo, refs, name, request.signal)
      : await gitee.createTag(repo, refs, name, typeof body.message === 'string' ? body.message : '', request.signal);
    invalidate();
    return { ok: true, ...result };
  }
  throw new GiteeError('未知操作。', 400);
}

/** 装配路由与其私有的会话缓存、响应缓存、单飞表。 */
export function registerRoutes(ctx, config = {}) {
  const settings = normalizeConfig(config);
  const jobs = new Map();
  const sessions = new Map();
  const responses = new Map();
  const inflight = new Map();
  const directory = config.cacheDirectory ?? join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'gitee');
  let handler;
  async function testcase(body) {
    const { createTestcases } = await import('./testcase/index.js');
    handler ??= createTestcases(ctx, directory);
    const token = await readToken(ctx);
    return handler(body, createGitee({ token, session: sessionFor(token), timeoutMs: settings.requestTimeoutMs }));
  }
  const catalogFile = join(directory, 'catalog-v1.json');
  const persist = config.cacheDirectory !== null;
  let disk = Promise.resolve();

  function saveCatalog(token, value) {
    if (!persist) return;
    const owner = createHash('sha256').update(token).digest('hex');
    disk = disk.then(async () => {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const temp = join(directory, randomUUID());
      try {
        await writeFile(temp, JSON.stringify({ owner, at: Date.now(), value }), { mode: 0o600, flag: 'wx' });
        await rename(temp, catalogFile);
      } finally {
        await unlink(temp).catch(() => {});
      }
    }).catch(() => {});
  }

  function sessionFor(token) {
    let session = sessions.get(token);
    if (!session) {
      session = createSession();
      sessions.set(token, session);
      while (sessions.size > 5) sessions.delete(sessions.keys().next().value);
    }
    return session;
  }

  function invalidate(accountChanged = false) {
    for (const job of inflight.values()) job.controller.abort();
    inflight.clear();
    responses.clear();
    for (const session of sessions.values()) session.clear();
    sessions.clear();
    if (accountChanged) jobs.clear();
    if (persist && accountChanged) {
      disk = disk.then(() => unlink(catalogFile)).catch(() => {});
      return disk;
    }
  }

  function remember(key, value, forced) {
    responses.delete(key);
    responses.set(key, { at: Date.now(), value, forced });
    while (responses.size > settings.maxResponseEntries) {
      responses.delete(responses.keys().next().value);
    }
  }

  ctx.inject(['connection'], (host) => {
    host.connection.fetch.register({
      path: '/api/dsh-gitee/workbench',
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch(request) {
        const headers = { 'cache-control': 'no-store' };
        try {
          if (request.method === 'POST') {
            return Response.json(await handlePost(ctx, settings, request, invalidate, jobs, testcase, persist ? directory : null), { headers });
          }
          const token = await readToken(ctx);
          const query = new URL(request.url).searchParams;
          const repo = query.get('repo');
          const repoList = typeof repo === 'string' ? repo.split(',').map(value => value.trim()).filter(Boolean) : [];
          const multiRepo = repoList.length > 1 && repoList.every(isRepo);
          const number = query.get('pr');
          const view = query.get('view');
          const filter = query.get('filter') ?? (view === 'issues' ? 'created' : 'all');
          const state = query.get('state') ?? (view === 'issues' ? 'all' : 'open');
          const page = Number(query.get('page') ?? 1);
          if (!Number.isSafeInteger(page) || page < 1) throw new GiteeError('分页参数无效。', 400);
          const skip = Number(query.get('skip') ?? 0);
          if (!Number.isSafeInteger(skip) || skip < 0) throw new GiteeError('分页参数无效。', 400);
          if (view === 'icon') {
            return new Response(ICON_SVG, {
              headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=3600' },
            });
          }
          const force = query.get('fresh') === '1';
          const firstPage = view === 'repositories' && page === 1 && Boolean(token);
          query.delete('fresh');
          query.sort();
          const key = `${token}:${query.toString()}`;
          const hit = responses.get(key);
          const age = hit ? Date.now() - hit.at : Number.POSITIVE_INFINITY;
          // 手动刷新绕过缓存，但一秒钟内刚刷出来的结果直接复用：
          // 否则连点两下刷新、或两个页面同时强制刷新，就会重复打一遍上游。
          const bypass = force && (!hit?.forced || age > 1000);
          const ttl = config.responseTtlMs == null
            ? ({ issues: 300000, pulls: 120000, branches: 300000, tags: 300000 }[view] ?? settings.responseTtlMs)
            : settings.responseTtlMs;
          if (hit && age >= ttl) responses.delete(key);
          if (hit && age < ttl && !bypass) {
            return Response.json(hit.value, { headers: { ...headers, 'x-dsh-gitee-cache': 'hit' } });
          }
          request.signal.throwIfAborted();
          let job = inflight.get(key);
          if (!job) {
            const session = sessionFor(token);
            if (bypass && view === 'repositories') session.forget(`repos:20:${page}`);
            if (bypass && view === 'repository') session.forget(`repo:${repo?.toLowerCase()}`);
            if (bypass && view === 'settings') session.forget('account');
            job = { controller: new AbortController(), readers: 0 };
            const gitee = createGitee({
              token, repositories: [], session, timeoutMs: settings.requestTimeoutMs,
              requestSignal: job.controller.signal,
              background: multiRepo || view === null || (view === 'repositories' && page > 1)
                || (view === 'issues' && filter !== 'created'),
            });
            job.promise = (async () => {
              if (firstPage && persist && !force && !hit) {
                const saved = await readFile(catalogFile, 'utf8').then(JSON.parse).catch(() => null);
                if (saved && Date.now() - saved.at < 1800000 &&
                    saved.owner === createHash('sha256').update(token).digest('hex') &&
                    Array.isArray(saved.value?.repositories) && saved.value.repositories.every(isRepo)) {
                  job.restored = true;
                  return saved.value;
                }
              }
              if (view === 'settings') {
                return {
                  configured: Boolean(token),
                  account: token ? await gitee.whoami().catch(() => '') : '',
                };
              }
              if (view === 'repositories') return gitee.repositories(page);
              if (view === 'contents') return gitee.contents(repo, query.get('ref'), query.get('path') ?? '');
              if (view === 'repository' && isRepo(repo)) return gitee.repository(repo);
              if (view === 'branches' && multiRepo) return gitee.refsAcross('branches', repoList, page);
              if (view === 'tags' && multiRepo) return gitee.refsAcross('tags', repoList, page);
              if (view === 'branches' && isRepo(repo)) return gitee.branches(repo, page);
              if (view === 'tags' && isRepo(repo)) return gitee.tags(repo, page);
              if (view === 'pulls' && multiRepo && PULL_FILTERS.includes(filter) && PULL_STATES.has(state)) {
                return gitee.pullsAcross(repoList, filter, state, page);
              }
              if (view === 'pulls' && PULL_FILTERS.includes(filter) && PULL_STATES.has(state)) {
                return gitee.pulls(repo, filter, state, page, undefined, skip);
              }
              if (view === 'issues' && ['all', 'created', 'participated'].includes(filter) && ISSUE_STATES.has(state)) {
                return gitee.issues(filter, state, page);
              }
              if (view === 'pull' && number !== null) return gitee.pull(repo, number, undefined, true);
              if (view === 'messages') return gitee.messages(page);
              if (view === null) {
                const group = query.get('group') ?? 'review';
                if (number === null && multiRepo) return gitee.inbox(repoList, page, group);
                if (number === null && !repo) {
                  return { configured: Boolean(token), account: '', repositories: [], rows: [], warnings: [], page, pageSize: 10, more: false };
                }
                return number === null ? gitee.inbox(repo, page, group) : gitee.pull(repo, number);
              }
              throw new GiteeError('无效的视图或筛选条件。', 400);
            })();
            inflight.set(key, job);
            job.promise.then(value => {
              if (inflight.get(key) !== job) return;
              inflight.delete(key);
              if (firstPage && !job.restored) saveCatalog(token, value);
              if (!value.warnings?.length) remember(key, value, force);
            }, () => {
              if (inflight.get(key) === job) inflight.delete(key);
            });
          }
          job.readers++;
          const cancel = () => {
            if (--job.readers === 0 && inflight.get(key) === job) {
              inflight.delete(key);
              job.controller.abort();
            }
          };
          request.signal.addEventListener('abort', cancel, { once: true });
          try {
            const value = await job.promise;
            return Response.json(value, { headers: { ...headers, 'x-dsh-gitee-cache': 'miss' } });
          } finally {
            request.signal.removeEventListener('abort', cancel);
          }
        } catch (error) {
          const known = error instanceof GiteeError;
          return Response.json({ error: known ? error.message : '工作台请求失败，请重试。' }, {
            status: known ? error.status : 500, headers,
          });
        }
      },
    });
  });
}
