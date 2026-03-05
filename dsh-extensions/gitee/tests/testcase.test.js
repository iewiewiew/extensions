import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestcases } from '../lib/testcase/index.js';
import { createGitee } from '../lib/gitee.js';

test('case settings persist, generate both files, reuse identical head and isolate accounts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gitee-cases-'));
  let calls = 0;
  const ctx = { get: key => key === 'agentDefaultModel'
    ? { currentSelection: () => ({ provider: 'test', model: 'stub' }) }
    : { async *stream(options) {
      calls++;
      assert.ok(!JSON.stringify(options).includes('private_value'));
      yield { type: 'text-delta', text: JSON.stringify({ summary: '测试重点', cases: [
        { module: '模块', title: '新增文本', steps: '检查内容', expected: '正确' },
      ] }) };
    } } };
  const api = createGitee({ token: 'fixture', fetchImpl: async url => {
    if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
    if (url.pathname.endsWith('/files')) return Response.json([{ filename: 'tmp.txt', patch: { diff: '+ token=private_value' } }]);
    return Response.json({ number: 2, title: 'test', head: { sha: 'abc' } });
  } });
  let handler = createTestcases(ctx, directory);
  const run = (action, data) => handler({ action: 'case.' + action, ...data }, api);
  assert.ok((await run('settings')).outputDir.endsWith('gitee-testcase'));
  await assert.rejects(run('save', { path: '../relative' }), /绝对路径/);
  const folder = (await run('save', { path: join(directory, '中文 输出') })).outputDir;
  handler = createTestcases(ctx, directory);
  const { provider, model, outputDir } = await run('list');
  assert.equal(outputDir, folder);
  assert.equal(provider, 'test');
  for (const force of [false, false, true]) {
    await run('generate', { provider, model, repo: 'org/demo', number: '2', force });
    let result;
    for (let n = 0; n < 100; n++) {
      result = await run('list');
      if (!result.task.running) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.ok(result.task.id, result.task.error);
    const { entry, markdown } = await run('read', { id: result.task.id });
    assert.match(markdown, /新增文本/);
    const csv = await readFile(join(entry.path, '测试用例.csv'), 'utf8');
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.equal(csv.split('\n')[0].split(',').length, 10);
    assert.equal(JSON.parse(await readFile(join(entry.path, 'meta.json'), 'utf8')).sha, 'abc');
  }
  assert.equal(calls, 2);
  assert.ok((await readdir(folder)).some(name => name.startsWith('.gitee-cases-')));
  assert.ok(!(await readdir(directory)).some(name => name.startsWith('cases-')));
  await run('save', { path: join(directory, 'other') });
  assert.deepEqual((await run('list')).history, []);
  assert.equal((await run('list')).task, undefined);
  await run('save', { path: folder });
  handler = createTestcases(ctx, directory);
  assert.equal((await run('list')).history.length, 2);
  assert.equal((await handler({ action: 'case.list' }, { whoami: async () => 'other' })).history.length, 0);
});

test('missing model does not block directory settings', async () => {
  const handler = createTestcases({ get: () => undefined }, await mkdtemp(join(tmpdir(), 'gitee-off-')));
  assert.equal((await handler({ action: 'case.settings' })).ready, false);
});

test('custom model uses bundled skill, keeps secrets separate and drops them on endpoint changes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gitee-model-'));
  const records = new Map();
  const store = {
    modifyRecord: async (id, fn) => records.set(id, await fn()),
    readRecord: id => records.get(id),
    deleteRecord: id => records.delete(id),
  };
  const ctx = { get: name => name === 'credentials' ? store : undefined };
  let sent;
  const request = async (url, options) => {
    sent = { url, ...options };
    const content = JSON.stringify({ cases: [{ module: '模块', title: '检查', steps: '打开', expected: '成功' }] });
    return Response.json({ choices: [{ message: { content } }] });
  };
  const api = {
    whoami: async () => 'me',
    pull: async () => ({ sha: 'abc', repo: 'org/demo', number: 1 }),
    pullFiles: async () => [{ filename: 'sample', patch: '+ hello', additions: 1, deletions: 0 }],
  };
  let handler = createTestcases(ctx, directory, request);
  const run = (action, data) => handler({ action: 'case.' + action, ...data }, api);
  const params = { mode: 'custom', address: 'https://example.org/v1/chat/completions', model: 'demo', key: 'mock-secret' };
  for (const address of ['http://example.org', 'https://user:key@example.org', 'https://example.org/?key=a']) {
    await assert.rejects(run('model', { ...params, address }), /地址/);
  }
  const result = await run('model', params);
  assert.equal(result.hasKey, true);
  assert.ok(!JSON.stringify(result).includes(params.key));
  await run('save', { path: directory });
  assert.ok(!(await readFile(join(directory, 'testcase.json'), 'utf8')).includes(params.key));
  handler = createTestcases(ctx, directory, request);
  const { provider, model } = await run('settings');
  await run('generate', { provider, model, repo: 'org/demo', number: 1 });
  let state;
  for (let i = 0; i < 100; i++) {
    state = await run('list');
    if (!state.task.running) break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.ok(state.task.id, state.task.error);
  assert.equal(sent.url, params.address);
  assert.equal(sent.headers.Authorization, 'Bearer mock-secret');
  assert.equal(sent.redirect, 'error');
  assert.match(sent.body, /拆解改动点/);
  assert.equal(JSON.parse(sent.body).model, 'demo');
  assert.equal((await run('model', { ...params, key: '' })).hasKey, true);
  assert.equal((await run('model', { ...params, key: '', address: 'http://localhost:11434/v1' })).hasKey, false);
  assert.equal(records.size, 0);
  await assert.rejects(run('generate', { provider, model, repo: 'org/demo', number: 1 }), /模型已变化/);
  assert.equal((await run('model', { mode: 'default' })).ready, false);
});

test('Issue uses requirement skill, isolates PR paths, refreshes on edits and handles empty descriptions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gitee-issue-'));
  const prompts = [];
  const ctx = { get: name => name === 'agentDefaultModel'
    ? { currentSelection: () => ({ provider: 'test', model: 'stub' }) }
    : { async *stream(options) {
      prompts.push(options.messages[0].content[0].text);
      yield { type: 'text-delta', text: JSON.stringify({ cases: [
        { module: '仓库', title: '验证搜索', steps: '搜索', expected: '匹配' },
      ] }) };
    } } };
  let body = '按名称搜索\ntoken=private_value';
  const api = createGitee({ token: 'fixture', fetchImpl: async url => {
    if (url.pathname.endsWith('/user')) return Response.json({ login: 'me' });
    assert.ok(url.pathname.endsWith('/repos/org/demo/issues/IA12'));
    return Response.json({ number: 'IA12', title: '仓库搜索', body, comments: 'not-included' });
  } });
  const handle = createTestcases(ctx, dir);
  const run = (action, data) => handle({ action: 'case.' + action, ...data }, api);
  await run('save', { path: dir });
  const params = { repo: 'org/demo', number: 'IA12', kind: 'issue', provider: 'test', model: 'stub' };
  await assert.rejects(run('generate', { ...params, number: '../other' }), /有效/);
  async function generate(prompt = '') {
    await run('generate', { ...params, prompt });
    for (let i = 0; i < 100; i++) {
      const { task } = await run('list');
      if (!task.running) return task;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('timeout');
  }
  const first = await generate();
  assert.ok(first.id, first.error);
  const { markdown, entry } = await run('read', { id: first.id });
  assert.equal(entry.kind, 'issue');
  assert.match(markdown, /需求来源：org\/demo Issue #IA12/);
  assert.doesNotMatch(markdown, /源分支|个文件/);
  assert.match(prompts[0], /analyze-requirement-generate-testcase/);
  assert.match(prompts[0], /按名称搜索/);
  assert.doesNotMatch(prompts[0], /private_value|not-included|diff --git|PR 信息/);
  assert.equal((await generate()).id, first.id);
  assert.equal(prompts.length, 1);
  body = '按名称精确搜索';
  assert.notEqual((await generate()).id, first.id);
  assert.equal(prompts.length, 2);
  body = '';
  assert.match((await generate()).error, /正文为空/);
  assert.ok((await generate('允许按名称搜索')).id);
});

test('legacy history imports only existing cases in the active output folder', async () => {
  const { loadHistory } = await import('../lib/testcase/index.js');
  const dir = await mkdtemp(join(tmpdir(), 'history-'));
  const root = await mkdtemp(join(dir, 'output-'));
  const path = await realpath(await mkdtemp(join(root, 'case-')));
  await writeFile(join(path, '测试用例.md'), 'test');
  const legacy = join(dir, 'cases-test.json');
  const rows = [{ path }, { path: join(root, 'missing') }, { path: dir }];
  await writeFile(legacy, JSON.stringify(rows));
  const result = await loadHistory(dir, root, 'test');
  assert.deepEqual(result.history, [{ path }]);
  assert.deepEqual(JSON.parse(await readFile(legacy, 'utf8')), rows);
  assert.deepEqual(JSON.parse(await readFile(result.index, 'utf8')), [{ path }]);
});
