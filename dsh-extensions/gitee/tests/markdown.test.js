import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// 通过插件工厂运行实际渲染函数，用轻量节点记录器代替桌面宿主。
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
let render;
const react = { createElement: (type, props, ...children) => ({ type, props, children: children.flat() }) };
runInNewContext(source.replace('inject: [\'slots\']', 'Markdown, inject: [\'slots\']'), {
  window: { __ModuleLoader__: { load(module) { render = module.factory(() => react).Markdown; } } },
});
function find(node, type) {
  if (!node?.children) return [];
  return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => find(child, type))];
}

test('README renders both tables with inline markup, alignment and escaped pipes', () => {
  const tree = render({ text: [
    '# 测试平台', '| 服务 | 本地开发 | Docker Compose |', '|---|:---:|---:|',
    '| MySQL | 本地自建 | `localhost:3306` |', '', '## 核心能力',
    '领域 | 要点', '---|---', '**接口** | A\\|B 和 `C|D`',
  ].join('\r\n') });
  assert.equal(find(tree, 'table').length, 2);
  assert.equal(find(tree, 'th').length, 5);
  const cells = find(tree, 'td');
  assert.equal(cells[1].props.style.textAlign, 'center');
  assert.equal(cells[2].props.style.textAlign, 'right');
  assert.equal(find(cells[2], 'code')[0].children[0], 'localhost:3306');
  assert.equal(find(cells[3], 'strong')[0].children[0], '接口');
  assert.equal(cells[4].children[0], 'A|B 和 ');
  assert.equal(find(cells[4], 'code')[0].children[0], 'C|D');
});

test('code fences and mismatched headers remain literal', () => {
  const tree = render({ text: '```md\na|b\n---|---\n```\n\na|b|c\n---|---' });
  assert.equal(find(tree, 'table').length, 0);
  assert.equal(find(tree, 'pre').length, 1);
});
