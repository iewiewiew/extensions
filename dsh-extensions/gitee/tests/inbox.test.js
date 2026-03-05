/** 待办：多来源独立翻页、按创建时间归并，消息独立查询。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGitee } from '../lib/gitee.js';

test('inbox groups and deduplicates V5 results and preserves partial results', async () => {
  const gitee = createGitee({
    token: 'fixture',
    repositories: ['team/project', 'TEAM/PROJECT', '../ignored'],
    async fetchImpl(url, { headers, redirect }) {
      assert.match(headers.authorization, / fixture$/);
      assert.equal(redirect, 'error');
      assert.equal(url.origin, 'https://gitee.com');
      assert.equal(url.searchParams.has('access_token'), false);
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      assert.ok(!url.pathname.endsWith('/threads'));
      if (url.pathname.endsWith('/pulls')) return Response.json([
        { number: 4, title: 'Review me' },
        ...(url.searchParams.has('author') ? [{ number: 5, title: 'No feedback' }] : []),
      ]);
      // 待办里的 Issue 只按创建人查，不再按指派人查。
      assert.equal(url.searchParams.get('creator'), 'me');
      assert.equal(url.searchParams.has('assignee'), false);
      if (url.searchParams.get('state') === 'progressing') return new Response(null, { status: 403 });
      return Response.json([{ number: 'IABC', title: 'My issue' }]);
    },
  });
  for (const group of ['review', 'testing']) {
    const result = await gitee.inbox('team/project', 1, group);
    assert.deepEqual(result.rows.map(row => row.number), ['4']);
    assert.equal(result.rows[0].reason, group === 'review' ? '待我评审' : '待我测试');
    assert.deepEqual(result.warnings, []);
  }
  const inbox = await gitee.inbox('team/project', 1, 'created');
  assert.deepEqual(inbox.rows.map(row => row.number), ['IABC']);
  assert.equal(inbox.rows[0].reason, '我创建的 Issue');
  assert.match(inbox.warnings[0], /没有访问/);
});

test('inbox queries use ten rows per page', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: ['team/project'],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      if (url.pathname.endsWith('/threads')) return Response.json({ list: [] });
      if (url.pathname.includes('/repos/')) assert.equal(url.searchParams.get('per_page'), '10');
      return Response.json([]);
    },
  });
  await gitee.inbox('team/project');
});

test('inbox merges sources by creation time and paginates ten rows at a time', async () => {
  const make = (n, day) => ({
    number: n, title: `PR ${n}`,
    created_at: `2026-01-${String(day).padStart(2, '0')}T00:00:00+08:00`,
    updated_at: `2026-01-${String(day).padStart(2, '0')}T00:00:00+08:00`,
  });
  const gitee = createGitee({
    token: 'fixture', repositories: ['team/project'],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      if (url.pathname.endsWith('/threads')) return Response.json({ list: [] });
      assert.equal(url.searchParams.get('per_page'), '10');
      if (url.pathname.endsWith('/pulls') && url.searchParams.has('assignee')) {
        const page = Number(url.searchParams.get('page'));
        if (page === 1) return Response.json(Array.from({ length: 10 }, (_, i) => make(i + 1, 30 - i)));
        if (page === 2) return Response.json(Array.from({ length: 5 }, (_, i) => make(i + 11, 19 - i)));
        return Response.json([]);
      }
      return Response.json([]);
    },
  });
  const first = await gitee.inbox('team/project', 1);
  assert.equal(first.rows.length, 10);
  assert.equal(first.more, true);
  assert.equal(first.pageSize, 10);
  assert.deepEqual(first.rows.map(row => row.number), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  const second = await gitee.inbox('team/project', 2);
  assert.deepEqual(second.rows.map(row => row.number), ['11', '12', '13', '14', '15']);
  assert.equal(second.more, false);
});

test('unread notifications appear directly, including enterprise links and read-filtering', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: ['team/project'],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      if (url.pathname.endsWith('/threads')) {
        assert.equal(url.searchParams.get('unread'), 'true');
        assert.equal(url.searchParams.get('per_page'), '10');
        return Response.json({ list: [
          { id: 7, unread: true, created_at: new Date(Date.now() - 60000).toISOString(), type: 'issue_state_change', content: 'Issue 被关闭',
            html_url: 'https://e.gitee.com/oschina/repos/team/project/issues/IABC' },
          { id: 8, unread: false, created_at: new Date(Date.now() - 60000).toISOString(), type: 'note_issue', content: '已读的不显示' },
          { id: 9, unread: true, created_at: new Date(Date.now() - 60000).toISOString(), mute: true, type: 'note_issue', content: '静音的不显示' },
        ] });
      }
      return Response.json([]);
    },
  });
  const inbox = await gitee.messages();
  assert.deepEqual(inbox.rows.map(row => row.number), ['7']);
  assert.equal(inbox.rows[0].typeLabel, 'Issue 状态');
  assert.equal(inbox.rows[0].url, 'https://e.gitee.com/oschina/repos/team/project/issues/IABC');
});

test('PR and issue rows carry the creator login', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: ['team/project'],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      if (url.pathname.endsWith('/threads')) return Response.json({ list: [] });
      if (url.pathname.endsWith('/pulls')) return Response.json([{ number: 1, user: { login: 'alice' } }]);
      return Response.json([{ number: 'IA', user: { login: 'bob' } }]);
    },
  });
  const inbox = await gitee.inbox('team/project');
  assert.equal(inbox.rows.find(row => row.kind === 'pull').author, 'alice');
  const issues = await gitee.inbox('team/project', 1, 'created');
  assert.equal(issues.rows[0].author, 'bob');
});

test('inbox orders by creation time even when update time says otherwise', async () => {
  const gitee = createGitee({
    token: 'fixture', repositories: ['team/project'],
    async fetchImpl(url) {
      if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
      if (url.pathname.endsWith('/threads')) return Response.json({ list: [] });
      if (url.pathname.endsWith('/pulls')) {
        return Response.json([
          { number: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-02-01T00:00:00Z' },
          { number: 2, created_at: '2026-01-05T00:00:00Z', updated_at: '2026-01-06T00:00:00Z' },
        ]);
      }
      return Response.json([]);
    },
  });
  const inbox = await gitee.inbox('team/project');
  // 2 号创建更晚，虽然 1 号更新更近，仍应排在前面。
  assert.deepEqual(inbox.rows.map(row => row.number), ['2', '1']);
});

test('each group advances independently without requesting other feeds', async () => {
  const calls = [];
  const api = createGitee({ token: 'fixture', async fetchImpl(url) {
    if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
    const q = url.searchParams;
    const group = q.has('assignee') ? 'review' : q.has('tester') ? 'testing' : q.get('state');
    calls.push(group);
    const page = Number(q.get('page'));
    return Response.json(Array.from({ length: page === 1 ? 10 : 1 }, (_, i) => ({
      number: (page - 1) * 10 + i + 1, created_at: new Date(2026, 0, 20 - i - 10 * (page - 1)).toISOString(),
    })));
  } });
  const review = await api.inbox('team/project', 2, 'review');
  assert.deepEqual(review.rows.map(row => row.number), ['11']);
  assert.deepEqual([...new Set(calls)], ['review']);
  calls.length = 0;
  const testing = await api.inbox('team/project', 1, 'testing');
  assert.equal(testing.rows.length, 10);
  assert.equal(testing.more, true);
  assert.deepEqual([...new Set(calls)], ['testing']);
  calls.length = 0;
  const issues = await api.inbox('team/project', 2, 'created');
  assert.deepEqual(issues.rows.map(row => row.number), ['11']);
  assert.deepEqual(new Set(calls), new Set(['open', 'progressing']));
});

test('messages keep all types within the rolling 30-day window only', async t => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const cutoff = now - 30 * 86400000;
  const api = createGitee({ token: 'fixture', async fetchImpl(url) {
    assert.equal(url.searchParams.get('since'), new Date(cutoff).toISOString());
    assert.equal(url.searchParams.has('type'), false);
    return Response.json({ list: Array.from({ length: 10 }, (_, id) => ({
      id, unread: true, type: id ? 'unknown_type' : 'pull_request_test',
      created_at: new Date(id === 0 ? now : cutoff + 1 - id).toISOString(),
      updated_at: new Date(now).toISOString(),
    })) });
  } });
  const result = await api.messages();
  assert.deepEqual(result.rows.map(row => row.number), ['0', '1']);
  assert.equal(result.more, false);
});
