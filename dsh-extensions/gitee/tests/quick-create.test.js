import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('quick form uses selected branch and resumes after a failed file step', async () => {
  const state = [];
  let index, component;
  const react = {
    useState(initial) {
      const i = index++;
      state[i] ??= initial;
      return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }];
    },
    useRef: initial => react.useState({ current: initial })[0],
    createElement: (type, props, ...children) => ({ type, props, children: children.flat() }),
  };
  const calls = [];
  const results = [{ step: 'file' }, { error: 'timeout' }, { step: 'pull', commit: 'abc' }, { step: 'done', number: 1 }];
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  runInNewContext(source.replace("inject: ['slots']", "QuickCreate, inject: ['slots']"), {
    window: { __ModuleLoader__: { load(module) { component = module.factory(() => react).QuickCreate; } } },
    crypto, fetch: async (_, options) => {
      calls.push(JSON.parse(options.body));
      const data = results.shift();
      return Response.json(data, { status: data.error ? 502 : 200 });
    },
  });
  const render = (refName = 'develop') => {
    index = 0;
    return component({ repo: 'team/project', branches: ['main', 'develop'], refName, canPush: true, onRefresh() {} });
  };
  const find = (node, label) => node?.type === 'button' && node.children.includes(label)
    ? node : node?.children?.map(child => find(child, label)).find(Boolean);
  assert.ok(find(render(''), '＋ 快速创建 PR').props.disabled);
  find(render(), '＋ 快速创建 PR').props.onClick();
  const dialog = render().children[1];
  assert.equal(dialog.type, 'dialog');
  let shown = false;
  dialog.props.ref({ showModal() { shown = true; } });
  assert.ok(shown);
  dialog.props.onCancel({ preventDefault() {} });
  assert.equal(render().type, 'div');
  assert.equal(calls.length, 0);
  find(render(), '＋ 快速创建 PR').props.onClick();
  render().children[1].children[0].props.onSubmit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[0].refs, 'develop');
  assert.equal(calls[0].base, 'develop');
  assert.equal(calls[0].path, 'tmp.txt');
  await find(render(), '重试当前步骤').props.onClick();
  assert.equal(calls.length, 4);
  assert.ok(calls.slice(1).every(call => call.resume && call.id === calls[0].id));
  assert.ok(find(render(), '再次创建'));
});
