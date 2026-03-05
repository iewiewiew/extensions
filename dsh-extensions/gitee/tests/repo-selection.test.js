import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
function mount(localStorage) {
  let hook, choice = null;
  const react = { useState: () => [choice, next => { choice = next; }] };
  runInNewContext(source.replace("inject: ['slots']", "useRepoSelection, inject: ['slots']"), {
    localStorage,
    window: { __ModuleLoader__: { load(module) { hook = module.factory(() => react).useRepoSelection; } } },
  });
  return hook;
}

test('selection ignores legacy defaults, isolates accounts and tabs, and persists explicit clears', () => {
  let data = JSON.stringify({ inbox: { repos: ['legacy/first'] }, 'repo-browser': { repo: 'legacy/first' } });
  const storage = { getItem: () => data, setItem: (_, value) => { data = value; } };
  let select = mount(storage);
  const views = ['inbox', 'pulls', 'repo-browser'];
  for (const view of views) {
    assert.equal(select('alice', view)[0].length, 0);
    select('alice', view)[1](['team/' + view]);
    assert.equal(select('bob', view)[0].length, 0);
    select('bob', view)[1](['other/repo']);
  }
  select = mount(storage);
  for (const view of views) {
    assert.deepEqual([...select('Alice', view)[0]], ['team/' + view]);
    select('alice', view)[1]([]);
    assert.equal(mount(storage)('alice', view)[0].length, 0);
    assert.deepEqual([...select('bob', view)[0]], ['other/repo']);
  }
  assert.equal(select('', 'inbox')[0].length, 0);
});
