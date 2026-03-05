/** lib/gitee.js：字段投影、筛选、分页、企业链接、仓库与创建、会话缓存。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGitee, refNameError } from '../lib/gitee.js';
import { createSession } from '../lib/session.js';

test('contents sorts directories first and fetches encoded paths at the selected ref', async () => {
  const api = createGitee({ token: 'fixture', repositories: [], async fetchImpl(url) {
    assert.equal(url.searchParams.get('ref'), 'feat/a');
    if (url.pathname.endsWith('/contents')) return Response.json([
      { type: 'file', name: 'a' }, { type: 'dir', name: 'z' },
    ]);
    assert.ok(url.pathname.endsWith('/contents/z/a%20%23.md'));
    return Response.json({ encoding: 'base64', content: Buffer.from('你好').toString('base64') });
  } });
  const list = await api.contents('team/project', 'feat/a');
  assert.deepEqual(list.entries.map(row => row.path), ['z', 'a']);
  assert.equal((await api.contents('team/project', 'feat/a', 'z/a #.md')).text, '你好');
  await assert.rejects(api.contents('team/project', 'main', '../secret'), /无效/);
});

test('contents skips binary previews', async () => {
  const api = createGitee({ token: 'fixture', repositories: [], fetchImpl: async () =>
    Response.json({ encoding: 'base64', content: 'AA==' }) });
  assert.match((await api.contents('team/project', 'main', 'bin')).unavailable, /二进制/);
});

test('role filters hold even when the upstream ignores tester/assignee', async () => {
  const rows = [
    { number: 1, testers: [{ login: 'me' }], assignees: [{ login: 'other' }] },
    { number: 2, testers: [{ login: 'other' }], assignees: [{ login: 'ME' }] },
  ];
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      // 模拟一个完全忽略 tester/assignee 的上游：什么都返回。
      return Response.json(rows, { headers: { total_count: '2', total_page: '1' } });
    },
  });
  const testing = await gitee.pulls('team/project', 'testing', 'open', 1);
  assert.deepEqual(testing.rows.map(row => row.number), ['1']);
  assert.equal(testing.total, null, '补过滤后不再冒用接口总数');
  const review = await gitee.pulls('team/project', 'review', 'open', 1);
  assert.deepEqual(review.rows.map(row => row.number), ['2']);
  const all = await gitee.pulls('team/project', 'all', 'open', 1);
  assert.deepEqual(all.rows.map(row => row.number), ['1', '2']);
  assert.equal(all.total, 2);
});

test('nested repository groups keep their raw V5 path (encoding would 404)', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      assert.equal(url.pathname, '/api/v5/repos/wei-org-001/aa/bb/repo/pulls');
      return Response.json([]);
    },
  });
  const result = await gitee.pulls('wei-org-001/aa/bb/repo', 'all', 'open', 1);
  assert.deepEqual(result.rows, []);
});

test('PR detail validates the repository and no longer requests changed files', async () => {
  const requested = [];
  const gitee = createGitee({
    token: 'fixture', repositories: ['team/project'],
    async fetchImpl(url) {
      requested.push(url.pathname);
      if (url.pathname.endsWith('/comments')) return Response.json([{ id: 1, body: 'Please update' }]);
      return Response.json({ number: 7, head: { sha: 'abc' }, body: '**Description**' });
    },
  });
  await assert.rejects(gitee.pull('outside/project', '7'), { status: 400 });
  await assert.rejects(gitee.pull('team/project', '../7'), { status: 400 });
  assert.equal(requested.length, 0);
  const detail = await gitee.pull('team/project', '7');
  assert.equal(detail.sha, 'abc');
  assert.equal(detail.files, undefined);
  assert.equal(detail.comments, undefined);
  assert.equal(detail.warnings, undefined);
  assert.equal(requested.some(path => path.endsWith('/files') || path.endsWith('/comments')), false);
});

test('PR browser lists accessible repositories and queries the requested state and role', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user/repos')) return Response.json([{ full_name: 'team/group/repo' }]);
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      assert.equal(url.pathname, '/api/v5/repos/team/group/repo/pulls');
      assert.deepEqual(Object.fromEntries(url.searchParams), { state: 'merged', page: '2', per_page: '20', tester: 'me' });
      return Response.json([{ number: 7, state: 'closed' }]);
    },
  });
  assert.deepEqual((await gitee.repositories(1)).repositories, ['team/group/repo']);
  assert.equal((await gitee.pulls('team/group/repo', 'testing', 'merged', 2)).rows[0].state, 'closed');
});

test('PR lists read totals from response headers and link enterprise repos to e.gitee.com', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      assert.equal(url.searchParams.get('state'), 'open');
      return Response.json([
        { number: 1, base: { repo: { namespace: { type: 'enterprise', path: 'oschina' } } } },
        { number: 2, base: { repo: { namespace: { type: 'projectgroup', path: 'team/group', parent: { type: 'enterprise', path: 'oschina' } } } } },
        { number: 3, base: { repo: { namespace: { type: 'personal', path: 'someone' } } } },
      ], { headers: { total_count: '42', total_page: '3' } });
    },
  });
  const result = await gitee.pulls('oschina/gitee', 'review', 'open', 2);
  assert.equal(result.total, 42);
  assert.equal(result.more, true);
  assert.equal(result.pageSize, 20);
  assert.equal(result.rows[0].url, 'https://e.gitee.com/oschina/repos/oschina/gitee/pulls/1');
  assert.equal(result.rows[1].url, 'https://e.gitee.com/oschina/repos/oschina/gitee/pulls/2');
  assert.equal(result.rows[2].url, 'https://gitee.com/oschina/gitee/pulls/3');
});

test('cross-repository issues use the creation filter, merge by creation time, and recognise collaborators', async () => {
  const newer = { number: 'IA', created_at: '2026-01-02T01:00:00+08:00', collaborators: [] };
  const older = { number: 'IB', created_at: '2026-01-01T16:00:00Z', collaborators: [{ login: 'ME' }] };
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user/repos')) return Response.json([{ full_name: 'team/a' }, { full_name: 'team/b' }]);
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      assert.equal(url.searchParams.get('sort'), 'created');
      assert.equal(url.searchParams.get('direction'), 'desc');
      if (url.pathname.endsWith('/user/issues')) {
        assert.equal(url.searchParams.get('filter'), 'created');
        return Response.json([{ ...newer, repository: { full_name: 'team/a' } }]);
      }
      return Response.json([url.pathname.includes('/team/a/') ? newer : older]);
    },
  });
  assert.deepEqual((await gitee.issues('all', 'all', 1)).rows.map(row => row.number), ['IA', 'IB']);
  assert.deepEqual((await gitee.issues('created', 'all', 1)).rows.map(row => row.number), ['IA']);
  assert.deepEqual((await gitee.issues('participated', 'all', 1)).rows.map(row => row.number), ['IB']);
});

test('issue lists forward the selected state and PR supports the author filter', async () => {
  const seen = [];
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      seen.push(`${url.pathname}?${url.searchParams}`);
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      if (url.pathname.endsWith('/pulls')) {
        assert.equal(url.searchParams.get('author'), 'me');
        return Response.json([
          { number: 1, user: { login: 'me' } },
          { number: 2, user: { login: 'other' } },
        ]);
      }
      assert.equal(url.searchParams.get('state'), 'progressing');
      return Response.json([]);
    },
  });
  await gitee.issues('created', 'progressing', 1);
  const mine = await gitee.pulls('team/project', 'created', 'open', 1);
  assert.deepEqual(mine.rows.map(row => row.number), ['1']);
  assert.ok(seen.some(entry => entry.includes('/user/issues') && entry.includes('state=progressing')));
});

test('repository context projects default branch, enterprise and permission, cached for ten minutes', async () => {
  let upstream = 0;
  const gitee = createGitee({
    token: 'fixture', repositories: [], session: createSession(),
    async fetchImpl() {
      upstream += 1;
      return Response.json({
        full_name: 'oschina/gitee', default_branch: 'master',
        namespace: { type: 'enterprise', path: 'oschina' },
        permission: { admin: false, push: true, pull: true },
      });
    },
  });
  const info = await gitee.repository('oschina/gitee');
  assert.equal(info.defaultBranch, 'master');
  assert.equal(info.enterprise, 'oschina');
  assert.equal(info.web, 'https://e.gitee.com/oschina/repos/oschina/gitee');
  assert.deepEqual(info.permission, { admin: false, push: true, pull: true });
  await gitee.repository('oschina/gitee');
  assert.equal(upstream, 1);
});

test('branch and tag rows carry protection, short sha and dates', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/branches')) {
        return Response.json([{
          name: 'master', protected: true,
          commit: { sha: '1234567890abcdef', commit: { committer: { date: '2026-01-02T00:00:00+08:00' }, message: 'subject\nbody' } },
        }], { headers: { total_count: '1', total_page: '1' } });
      }
      return Response.json([{ name: 'v1.0.0', message: 'release', commit: { sha: 'abcdef1234567890', date: '2026-01-01T00:00:00Z' } }]);
    },
  });
  const branches = await gitee.branches('team/project', 1);
  assert.deepEqual(branches.rows[0], {
    name: 'master', protected: true, sha: '12345678', committed: '2026-01-02T00:00:00+08:00', message: 'subject',
  });
  assert.equal(branches.total, 1);
  const tags = await gitee.tags('team/project', 1);
  assert.deepEqual(tags.rows[0], { name: 'v1.0.0', message: 'release', sha: 'abcdef12', committed: '2026-01-01T00:00:00Z' });
});

test('createBranch and createTag post form bodies and reject bad ref names first', async () => {
  const calls = [];
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url, init) {
      calls.push({ url: String(url), method: init.method, body: init.body, auth: init.headers.authorization });
      return Response.json({ name: 'feature/x' });
    },
  });
  await gitee.createBranch('team/project', 'main', 'feature/x');
  await gitee.createTag('team/project', 'main', 'v1.0.0', 'first release');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url, 'https://gitee.com/api/v5/repos/team/project/branches');
  assert.equal(calls[0].auth, 'token fixture');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0].body)), { refs: 'main', branch_name: 'feature/x' });
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[1].body)), { refs: 'main', tag_name: 'v1.0.0', tag_message: 'first release' });
  await assert.rejects(gitee.createBranch('team/project', 'main', 'bad name'), { status: 400 });
  await assert.rejects(gitee.createTag('team/project', 'main', '../evil'), { status: 400 });
  assert.equal(calls.length, 2);
});

test('refNameError accepts normal names and rejects invalid git refs', () => {
  for (const good of ['master', 'feature/login', 'v1.0.0', 'release-2026']) assert.equal(refNameError(good), null);
  for (const bad of ['', 'bad name', 'a..b', '.hidden', 'a/', '/a', 'a//b', 'a@{b}', 'x.lock', '@']) {
    assert.equal(typeof refNameError(bad), 'string', bad);
  }
});

test('the account and repository catalog are cached per token session', async () => {
  let upstream = 0;
  const session = createSession();
  const gitee = createGitee({
    token: 'fixture', repositories: [], session,
    async fetchImpl(url) {
      upstream += 1;
      return Response.json(url.pathname.endsWith('/user') ? { login: 'me' } : [{ full_name: 'team/a' }]);
    },
  });
  assert.equal(await gitee.whoami(), 'me');
  assert.equal(await gitee.whoami(), 'me');
  await gitee.repositories(1);
  await gitee.repositories(1);
  assert.equal(upstream, 2);
  session.clear();
  await gitee.whoami();
  assert.equal(upstream, 3);
});

test('role filters skip empty upstream pages instead of returning a false empty page', async () => {
  const requested = [];
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      assert.equal(url.pathname, '/api/v5/repos/team/project/pulls');
      const page = Number(url.searchParams.get('page'));
      requested.push(page);
      if (page === 1) {
        return Response.json([{ number: 1, testers: [{ login: 'other' }] }],
          { headers: { total_count: '2', total_page: '2' } });
      }
      return Response.json([{ number: 2, testers: [{ login: 'me' }] }],
        { headers: { total_count: '2', total_page: '2' } });
    },
  });
  const result = await gitee.pulls('team/project', 'testing', 'open', 1);
  assert.deepEqual(result.rows.map(row => row.number), ['2']);
  assert.equal(result.more, false);
  assert.equal(result.total, null);
  assert.deepEqual(requested, [1, 2]);
});

test('branches and tags are sorted by commit time descending', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/branches')) {
        return Response.json([
          { name: 'old', commit: { sha: 'a'.repeat(40), commit: { committer: { date: '2025-12-01T00:00:00Z' } } } },
          { name: 'new', commit: { sha: 'b'.repeat(40), commit: { committer: { date: '2026-01-01T00:00:00Z' } } } },
        ]);
      }
      return Response.json([
        { name: 'v0.1.0', commit: { sha: 'a'.repeat(40), date: '2025-12-01T00:00:00Z' } },
        { name: 'v1.0.0', commit: { sha: 'b'.repeat(40), date: '2026-01-01T00:00:00Z' } },
      ]);
    },
  });
  assert.deepEqual((await gitee.branches('team/project', 1)).rows.map(row => row.name), ['new', 'old']);
  assert.deepEqual((await gitee.tags('team/project', 1)).rows.map(row => row.name), ['v1.0.0', 'v0.1.0']);
});

test('pullsAcross merges selected repos by creation time and sums totals', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      const rows = url.pathname.includes('/team/a/')
        ? [{ number: 1, created_at: '2026-01-01T00:00:00Z', user: { login: 'me' } }]
        : [{ number: 2, created_at: '2026-01-03T00:00:00Z', user: { login: 'me' } }];
      return Response.json(rows, { headers: { total_count: '1', total_page: '1' } });
    },
  });
  const result = await gitee.pullsAcross(['team/a', 'team/b'], 'all', 'open', 1);
  assert.deepEqual(result.rows.map(row => row.number), ['2', '1']);
  assert.equal(result.total, 2);
});

test('refsAcross carries repo, web and default flag across selected repos', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: [],
    async fetchImpl(url) {
      if (/\/repos\/team\/[ab]$/.test(url.pathname)) {
        return Response.json({ full_name: 'x', default_branch: 'master', namespace: { type: 'personal', path: 'team' } });
      }
      if (url.pathname.endsWith('/branches')) {
        const repo = url.pathname.includes('/team/a/') ? 'team/a' : 'team/b';
        return Response.json([{
          name: 'master',
          commit: { sha: 'a'.repeat(40), commit: { committer: { date: repo === 'team/a' ? '2026-01-02T00:00:00Z' : '2026-01-01T00:00:00Z' }, message: 'm' } },
        }], { headers: { total_count: '1', total_page: '1' } });
      }
      return Response.json([]);
    },
  });
  const result = await gitee.refsAcross('branches', ['team/a', 'team/b'], 1);
  assert.deepEqual(result.rows.map(row => row.repo), ['team/a', 'team/b']);
  assert.ok(result.rows.every(row => row.isDefault && row.web === `https://gitee.com/${row.repo}`));
  assert.equal(result.total, 2);
});

test('multi-repo branches and tags retain tied commits and names without dates', async () => {
  for (const kind of ['branches', 'tags']) {
    const api = createGitee({ token: 'fixture', fetchImpl: async url =>
      Response.json(url.pathname.endsWith('/' + kind)
        ? ['z', 'a'].map(name => ({ name, commit: { sha: 'same' } })) : {}) });
    const result = await api.refsAcross(kind, ['team/a', 'team/b'], 1);
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(result.rows.map(row => row.name), ['a', 'z', 'a', 'z']);
  }
});

test('multi-page totals count each repository once', async () => {
  const api = createGitee({ token: 'fixture', fetchImpl: async url => {
    if (!url.pathname.endsWith('/tags')) return Response.json({});
    const second = url.searchParams.get('page') === '2';
    return Response.json([{ name: second ? 'b' : 'a' }], { headers: { total_count: '2', total_page: '2' } });
  } });
  const result = await api.refsAcross('tags', ['team/a', 'team/b'], 1);
  assert.equal(result.total, 4);
  assert.equal(result.rows.length, 4);
});

test('enterprise issues use the enterprise workspace, personal issues retain community URLs', async () => {
  const api = createGitee({ token: 'fixture', fetchImpl: async () => Response.json([
    { number: 'IA', repository: { full_name: 'team/group/app', namespace: {
      parent: { parent: { type: 'enterprise', path: 'corp' } },
    } }, html_url: 'https://gitee.com/team/group/app/issues/IA' },
    { number: 'IB', repository: { full_name: 'me/app', namespace: { type: 'personal' } } },
  ]) });
  const { rows } = await api.issues('created', 'all', 1);
  assert.equal(rows.find(row => row.number === 'IA').url, 'https://e.gitee.com/corp/issues/list?issue=IA');
  assert.equal(rows.find(row => row.number === 'IB').url, 'https://gitee.com/me/app/issues/IB');
});

test('inbox reuses repository metadata and preserves notification anchors', async () => {
  const session = createSession();
  const options = { token: 'fixture', session, fetchImpl: async url => {
    if (url.pathname.endsWith('/user/repos')) return Response.json([{ full_name: 'team/app', enterprise: { path: 'corp' } }]);
    if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
    if (url.pathname.endsWith('/threads')) return Response.json({ list: [
      { id: 1, unread: true, created_at: new Date(Date.now() - 60000).toISOString(), html_url: 'https://gitee.com/team/app/pulls/3#note_2' },
    ] });
    if (url.pathname.endsWith('/issues')) return Response.json([{ number: 'IC' }]);
    return Response.json([]);
  } };
  await createGitee(options).repositories(1);
  const { rows } = await createGitee(options).inbox('team/app', 1, 'created');
  const messages = await createGitee(options).messages();
  assert.equal(messages.rows[0].url, 'https://e.gitee.com/corp/repos/team/app/pulls/3#note_2');
  assert.equal(rows.find(row => row.kind === 'issue').url, 'https://e.gitee.com/corp/issues/list?issue=IC');
  session.clear();
  assert.equal(session.enterprises.size, 0);
});
