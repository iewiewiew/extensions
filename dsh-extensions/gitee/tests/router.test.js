/** 路由：凭据来源、写动作、同源校验、响应缓存与失效、配置夹取。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { apply } from '../index.js';
import { createSession } from '../lib/session.js';
import { dirname, join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { hostContext, tempStatePath } from './helpers.js';

test('code view caches directories separately for each ref', async t => {
  const route = hostContext({
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) },
  });
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    calls++;
    return Response.json([{ name: url.searchParams.get('ref'), type: 'file' }]);
  });
  for (const ref of ['main', 'main', 'dev']) {
    const response = await route().fetch(new Request(
      'https://localhost/api/dsh-gitee/workbench?view=contents&repo=team%2Fa&path=&sha=&ref=' + ref));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).entries[0].name, ref);
  }
  assert.equal(calls, 2);
});

test('inbox merges selected repositories, preserves same-number PRs and pages within each group', async t => {
  const route = hostContext({
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) },
  });
  let notices = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
    if (url.pathname.endsWith('/threads')) {
      notices++;
      return Response.json({ list: [] });
    }
    if (!url.pathname.endsWith('/pulls')) return Response.json([]);
    return Response.json(Array.from({ length: 6 }, (_, i) => ({
      number: i + 1, created_at: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
    })));
  });
  const read = async page => (await route().fetch(new Request(
    `https://localhost/api/dsh-gitee/workbench?repo=team/a%2Cteam/b&page=${page}`))).json();
  const first = await read(1);
  assert.equal(notices, 0);
  assert.equal(first.rows.length, 10);
  assert.equal(first.more, true);
  const last = await read(2);
  assert.deepEqual(last.rows.map(row => row.repo).sort(), ['team/a', 'team/b']);
  assert.ok(last.rows.every(row => row.number === '1' && row.reason === '待我评审'));
  assert.equal(last.more, false);
  const request = query => route().fetch(new Request('https://localhost/api/dsh-gitee/workbench?' + query));
  const testing = await (await request('repo=team/a&group=testing')).json();
  assert.equal(testing.rows[0].reason, '待我测试');
  assert.equal(notices, 0);
  assert.equal((await request('repo=team/a&group=invalid')).status, 400);
  assert.equal((await request('view=messages&page=2')).status, 200);
  assert.equal(notices, 1);
});

test('host registers an authenticated Harness route for reads and page-managed settings', async () => {
  let route;
  apply({
    inject(services, mount) {
      assert.deepEqual(services, ['connection']);
      mount({ connection: { fetch: { register(value) { route = value; } } } });
    },
  });
  assert.deepEqual(route.methods, ['GET', 'POST']);
  assert.equal(route.path, '/api/dsh-gitee/workbench');
  const response = await route.fetch(new Request('https://localhost/api/dsh-gitee/workbench?pr=1'));
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('the token is read from the credential record and never from the environment', async () => {
  const previous = process.env.GITEE_TOKEN;
  process.env.GITEE_TOKEN = 'env-token';
  const calls = [];
  const route = hostContext({
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'record-token' }) },
    config: { statePath: await tempStatePath() },
  });
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), auth: init?.headers?.authorization });
    return Response.json({ login: 'me' });
  };
  try {
    const response = await route().fetch(new Request('https://localhost/api/dsh-gitee/workbench?view=settings'));
    const value = await response.json();
    assert.equal(value.configured, true);
    assert.equal(value.account, 'me');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].auth, 'Bearer record-token');
  } finally {
    globalThis.fetch = original;
    if (previous === undefined) delete process.env.GITEE_TOKEN;
    else process.env.GITEE_TOKEN = previous;
  }
});

test('saving a token verifies it first and stores only the api-key record', async () => {
  const written = [];
  const route = hostContext({
    credentials: { readRecord: async () => undefined, modifyRecord: async (key, mutate) => {
      written.push({ key, record: await mutate(undefined) });
    } },
    config: { statePath: await tempStatePath() },
  });
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ login: 'me' });
  try {
    const response = await route().fetch(new Request('https://localhost/api/dsh-gitee/workbench', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'token', token: '  record-token  ' }),
    }));
    assert.equal(response.status, 200);
    const value = await response.json();
    assert.equal(value.account, 'me');
    assert.equal(JSON.stringify(value).includes('record-token'), false);
    assert.deepEqual(written, [{ key: 'gitee/token', record: { kind: 'api-key', key: 'record-token' } }]);
  } finally {
    globalThis.fetch = original;
  }
});

test('a malformed or unverifiable token is rejected before anything is stored', async () => {
  const written = [];
  const route = hostContext({
    credentials: { readRecord: async () => undefined, modifyRecord: async (key, mutate) => { written.push(await mutate(undefined)); } },
    config: { statePath: await tempStatePath() },
  });
  const post = body => route().fetch(new Request('https://localhost/api/dsh-gitee/workbench', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  assert.equal((await post({ action: 'token', token: 'bad token' })).status, 400);
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ message: 'bad' }, { status: 401 });
  try {
    assert.equal((await post({ action: 'token', token: 'expired' })).status, 401);
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(written, []);
});


test('the workbench route serves the packaged icon and defaults PR state to open', async () => {
  const route = hostContext({ credentials: { readRecord: async () => undefined } });
  const icon = await route().fetch(new Request('https://localhost/api/dsh-gitee/workbench?view=icon'));
  assert.equal(icon.status, 200);
  assert.match(icon.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(await icon.text(), /<svg/);
  const rejected = await route().fetch(new Request('https://localhost/api/dsh-gitee/workbench?view=pulls&state=rejected'));
  assert.equal(rejected.status, 400);
});

test('the workbench route accepts the created PR filter and forwards author', async t => {
  const route = hostContext({
    config: { statePath: await tempStatePath() },
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) },
  });
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).endsWith('/user')) return Response.json({ login: 'me' });
    assert.equal(new URL(String(url)).searchParams.get('author'), 'me');
    return Response.json([]);
  });
  const response = await route().fetch(new Request(
    'https://localhost/api/dsh-gitee/workbench?view=pulls&filter=created&state=open&repo=team/project&page=1'));
  assert.equal(response.status, 200, await response.clone().text());
  assert.deepEqual((await response.json()).rows, []);
});

test('multi-repo PR queries dispatch to the across-repos implementation', async t => {
  const route = hostContext({
    config: { statePath: await tempStatePath() },
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) },
  });
  const upstream = [];
  t.mock.method(globalThis, 'fetch', async url => {
    upstream.push(String(url));
    return Response.json([], { headers: { total_count: '0', total_page: '0' } });
  });
  const response = await route().fetch(new Request(
    'https://localhost/api/dsh-gitee/workbench?view=pulls&filter=all&state=open&repo=team/a,team/b&page=1'));
  assert.equal(response.status, 200, await response.clone().text());
  assert.deepEqual(upstream.map(url => new URL(url).pathname).sort(),
    ['/api/v5/repos/team/a/pulls', '/api/v5/repos/team/b/pulls']);
});

test('the route creates refs after validation and invalidates cached lists', async t => {
  const route = hostContext({
    config: { statePath: await tempStatePath() },
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) },
  });
  const upstream = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    upstream.push({ url: String(url), method: init?.method ?? 'GET' });
    return Response.json(init?.method === 'POST' ? { name: 'feature/x' } : []);
  });
  const post = body => route().fetch(new Request('https://localhost/api/dsh-gitee/workbench', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  const list = () => route().fetch(new Request('https://localhost/api/dsh-gitee/workbench?view=branches&repo=team/project&page=1'));
  assert.equal((await post({ action: 'branch.create', repo: 'team/project', name: 'bad name' })).status, 400);
  assert.equal(upstream.length, 0);
  await list();
  await list();
  assert.equal(upstream.filter(call => call.url.includes('/branches')).length, 1, '列表第二次走缓存');
  assert.equal((await post({ action: 'branch.create', repo: 'team/project', refs: 'main', name: 'feature/x' })).status, 200);
  await list();
  assert.equal(upstream.filter(call => call.url.includes('/branches') && call.method === 'GET').length, 2, '创建后缓存失效');
  assert.ok(upstream.some(call => call.method === 'POST' && call.url.endsWith('/repos/team/project/branches')));
});

test('identical queries reuse the cached response and fresh=1 forces a refetch', async t => {
  const route = hostContext({
    config: { statePath: await tempStatePath() },
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) },
  });
  let upstream = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    upstream += 1;
    return Response.json([{ full_name: 'team/a' }]);
  });
  const get = suffix => route().fetch(new Request(`https://localhost/api/dsh-gitee/workbench?view=repositories&page=1${suffix}`));
  const first = await get('');
  const second = await get('');
  assert.equal(upstream, 1);
  assert.equal(second.headers.get('x-dsh-gitee-cache'), 'hit');
  await get('&fresh=1');
  assert.equal(upstream, 2);
  assert.equal((await get('')).headers.get('x-dsh-gitee-cache'), 'hit');
  const [a, b] = await Promise.all([get('&fresh=1'), get('&fresh=1')]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  // 紧接着的强制刷新最多只补一次上游：要么共享进行中的请求，要么复用刚刷出的结果。
  assert.ok(upstream <= 3, `并发刷新重复打了上游（${upstream} 次）`);
});

test('background queries leave capacity for interactive requests and queued cancellation', async () => {
  const session = createSession();
  const gate = Promise.withResolvers();
  let active = 0;
  const slow = Array.from({ length: 6 }, () => session.limit(async () => {
    active++;
    await gate.promise;
  }, true));
  await session.limit(() => assert.equal(active, 4));
  const controller = new AbortController();
  const queued = session.limit(() => assert.fail(), true, controller.signal);
  controller.abort();
  await assert.rejects(queued, { name: 'AbortError' });
  gate.resolve();
  await Promise.all(slow);
});

test('catalog restores 20 names across restarts only for the same credential', async t => {
  const cacheDirectory = dirname(await tempStatePath());
  let key = 'fixture-a';
  const boot = () => hostContext({
    credentials: { readRecord: async () => ({ kind: 'api-key', key }) }, config: { cacheDirectory },
  })();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    calls++;
    assert.equal(url.searchParams.get('per_page'), '20');
    return Response.json(Array.from({ length: 20 }, (_, i) => ({ full_name: 'team/r' + i })));
  });
  const read = async () => (await boot().fetch(new Request('https://localhost/?view=repositories&page=1'))).json();
  assert.equal((await read()).more, true);
  const file = join(cacheDirectory, 'catalog-v1.json');
  for (let i = 0; i < 100; i++) {
    if (await readFile(file, 'utf8').catch(() => '')) break;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.equal((await read()).repositories.length, 20);
  assert.equal(calls, 1);
  key = 'fixture-b';
  await read();
  assert.equal(calls, 2);
});

test('cross-origin write requests are rejected before body handling', async () => {
  const route = hostContext({
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) },
  });
  const response = await route().fetch(new Request('https://localhost/api/dsh-gitee/workbench', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
    body: JSON.stringify({ action: 'logout' }),
  }));
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /跨站/);
});

test('credential read failures are surfaced instead of appearing unconfigured', async () => {
  const route = hostContext({
    credentials: { readRecord: async () => { throw new Error('vault down'); } },
  });
  const response = await route().fetch(new Request('https://localhost/api/dsh-gitee/workbench?view=settings'));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /凭据存储/);
});

test('the response cache is bounded by maxResponseEntries', async t => {
  const route = hostContext({
    config: { statePath: await tempStatePath(), maxResponseEntries: 10 },
    credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) },
  });
  let upstream = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    upstream += 1;
    const number = Number(new URL(String(url)).pathname.split('/').pop());
    return Response.json({ number, title: `PR ${number}` });
  });
  const read = number => route().fetch(new Request(
    `https://localhost/api/dsh-gitee/workbench?view=pull&repo=team/project&pr=${number}`));
  for (let number = 1; number <= 11; number += 1) assert.equal((await read(number)).status, 200);
  assert.equal((await read(1)).status, 200);
  assert.equal(upstream, 12, '最早的一条应该被逐出后重新请求');
});



test('token verification reports a network failure as 502 without storing the token', async () => {
  const written = [];
  const route = hostContext({
    credentials: {
      readRecord: async () => undefined,
      modifyRecord: async (key, mutate) => { written.push({ key, record: await mutate(undefined) }); },
    },
  });
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('network down'); };
  try {
    const response = await route().fetch(new Request('https://localhost/api/dsh-gitee/workbench', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'token', token: 'fixture' }),
    }));
    assert.equal(response.status, 502);
    assert.deepEqual(written, []);
  } finally {
    globalThis.fetch = original;
  }
});

function quickFixture(t, { file, lost, existing, lostBranch, lostPull, foreign, permission = true } = {}) {
  const route = hostContext({ credentials: { readRecord: async () => ({ kind: 'api-key', key: 'fixture' }) } });
  const writes = [];
  let tip;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = decodeURIComponent(url.pathname).replace('/api/v5/repos/team/project', '');
    if (init.method) {
      const data = Object.fromEntries(new URLSearchParams(init.body));
      writes.push({ path, method: init.method, data });
      if (path === '/branches') { tip = 'start'; if (lostBranch) throw new Error('lost branch'); return Response.json({ name: data.branch_name }); }
      if (path === '/contents/tmp.txt') {
        tip = 'new';
        file = { type: 'file', sha: 'blob', content: data.content };
        if (lost) throw new Error('lost response');
        return Response.json({ commit: { sha: tip } });
      }
      if (path === '/pulls') {
        if (lostPull) { existing = true; throw new Error('lost PR'); }
        return Response.json({ number: 9 });
      }
    }
    if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
    if (path === '/commits/new') return Response.json({
      sha: 'new', parents: [{ sha: 'start' }], author: { login: foreign ? 'other' : 'me' },
      commit: { message: 'add' }, files: [{ filename: 'tmp.txt' }],
    });
    if (!path) return Response.json({ enterprise: { path: 'corp' }, permission: { push: permission } });
    if (path === '/branches/develop') return Response.json({ commit: { sha: 'start' } });
    if (path === '/branches/test/x' && tip) return Response.json({ commit: { sha: tip } });
    if (path === '/contents/tmp.txt' && file) return Response.json(file);
    if (path === '/contents/tmp.txt' && !lost) return Response.json([]);
    if (path === '/pulls') return Response.json(existing ? [{ number: 4, head: { ref: 'test/x', sha: 'new', repo: { full_name: 'team/project' } }, base: { ref: 'develop' } }] : []);
    return new Response(null, { status: 404 });
  });
  const step = async (patch = {}) => {
    const response = await route().fetch(new Request('https://localhost/api/dsh-gitee/workbench', {
      method: 'POST', body: JSON.stringify({
        action: 'quick.step', id: 'a'.repeat(36), repo: 'team/project', refs: 'develop', base: 'develop',
        name: 'test/x', path: 'tmp.txt', content: '测试', message: 'add', title: 'test', body: '', ...patch,
      }),
    }));
    return { status: response.status, ...await response.json() };
  };
  return { step, writes };
}

test('quick PR creates from selected branch, commits only on new head and reuses result', async t => {
  const { step, writes } = quickFixture(t);
  assert.equal((await step()).step, 'file');
  assert.equal((await step({ resume: true })).commit, 'new');
  assert.equal((await step()).number, 9);
  assert.equal((await step()).url, 'https://e.gitee.com/corp/repos/team/project/pulls/9');
  assert.deepEqual(writes.map(w => w.path), ['/branches', '/contents/tmp.txt', '/pulls']);
  assert.equal(writes[0].data.refs, 'develop');
  assert.equal(writes[1].data.branch, 'test/x');
  assert.equal(Buffer.from(writes[1].data.content, 'base64').toString(), '测试');
  assert.deepEqual(writes[2].data, { title: 'test', body: '', base: 'develop', head: 'test/x' });
});

test('existing file needs exact approval and existing PR is reused', async t => {
  const { step, writes } = quickFixture(t, { file: { type: 'file', sha: 'old' }, existing: true });
  await step();
  assert.equal((await step()).step, 'confirm');
  assert.equal((await step({ sha: 'wrong' })).step, 'confirm');
  assert.equal(writes.length, 1);
  assert.equal((await step({ sha: 'old' })).step, 'pull');
  assert.equal(writes[1].method, 'PUT');
  assert.equal(writes[1].data.sha, 'old');
  assert.equal((await step()).number, 4);
  assert.equal(writes.length, 2);
});

test('lost commit response is reconciled before retry', async t => {
  const { step, writes } = quickFixture(t, { lost: true });
  await step();
  assert.equal((await step()).status, 502);
  assert.equal((await step()).commit, 'new');
  assert.equal(writes.length, 2);
});

test('quick PR rejects invalid input, expired tasks and missing push permission', async t => {
  const { step, writes } = quickFixture(t, { permission: false });
  assert.equal((await step({ name: 'develop' })).status, 400);
  assert.equal((await step({ path: '../tmp.txt' })).status, 400);
  assert.equal((await step({ resume: true })).status, 409);
  assert.equal((await step()).status, 403);
  assert.equal(writes.length, 0);
});

test('branch response loss never adopts an ambiguous branch', async t => {
  const { step, writes } = quickFixture(t, { lostBranch: true });
  assert.equal((await step()).status, 409);
  assert.equal((await step()).status, 409);
  assert.equal(writes.length, 1);
});

test('same file content from another author cannot resume a quick PR', async t => {
  const { step, writes } = quickFixture(t, { lost: true, foreign: true });
  await step();
  assert.equal((await step()).status, 502);
  assert.equal((await step()).status, 409);
  assert.equal(writes.length, 2);
});

test('lost PR response recovers by repository, head SHA and base without another POST', async t => {
  const { step, writes } = quickFixture(t, { lostPull: true });
  await step();
  await step();
  assert.equal((await step()).status, 502);
  assert.equal((await step()).number, 4);
  assert.equal(writes.length, 3);
});

test('logout removes state, testcase settings and model credential but keeps generated history', async () => {
  const state = await tempStatePath();
  const cacheDirectory = dirname(state);
  const config = join(cacheDirectory, 'testcase.json');
  const credential = 'gitee/model-12345678-1234-1234-1234-123456789abc';
  const history = join(cacheDirectory, '.gitee-cases-test.json');
  await writeFile(state, '{}');
  await writeFile(config, JSON.stringify({ credential, outputDir: cacheDirectory }));
  await writeFile(history, '[]');
  const deleted = [];
  const route = hostContext({ config: { cacheDirectory }, credentials: {
    readRecord: async () => null, deleteRecord: async key => deleted.push(key),
  } });
  const logout = () => route().fetch(new Request('https://localhost/api/dsh-gitee/workbench', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://localhost' },
    body: JSON.stringify({ action: 'logout' }),
  }));
  assert.equal((await logout()).status, 200);
  assert.deepEqual(deleted, [credential, 'gitee/token']);
  for (const file of [state, config]) await assert.rejects(readFile(file), { code: 'ENOENT' });
  assert.equal(await readFile(history, 'utf8'), '[]');
  assert.equal((await logout()).status, 200);
});
