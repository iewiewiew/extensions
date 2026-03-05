import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

/**
 * 用桩 React 与桩上下文跑一遍客户端半：验证 module loader 契约、slot 名与工具栏入口，
 * 以及两个页面组件在最小状态下不抛错（真正的渲染仍需宿主页面）。
 */
function boot({ interactive = false } = {}) {
  const registrations = [];
  const state = [];
  let cursor = 0;
  const timers = new Map();
  const listeners = new Map();
  const effects = [];
  let timerId = 0;
  const anchor = { getBoundingClientRect: () => ({ top: 600, bottom: 628, right: 760 }), focus() {} };

  const React = {
    createElement: (...args) => ({ args }),
    useState(initial) {
      if (!interactive) return [initial, () => {}];
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value) => { state[index] = value; }];
    },
    useEffect: (fn) => { if (interactive) effects.push(fn); else fn(); },
    useCallback: (fn) => fn,
    useRef(initial) {
      if (!interactive) return { current: initial };
      const index = cursor++;
      if (!(index in state)) state[index] = { current: initial };
      return state[index];
    },
  };

  const document = {
    visibilityState: 'visible',
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type) => listeners.delete(type),
    createElement: () => ({ click: () => {}, style: {}, set href(value) {}, set download(value) {}, set type(value) {}, set accept(value) {}, set onchange(value) {} }),
  };

  const ctx = {
    get: () => undefined,
    slots: {
      inject: (slot, callback) => { callback(); },
      register: (options, component) => { registrations.push({ ...options, component }); return () => {}; },
    },
  };

  let loaded;
  const sandbox = {
    window: { innerWidth: 900, innerHeight: 700, __ModuleLoader__: { load: (definition) => { loaded = definition; } } },
    document,
    console,
    fetch: async () => { throw new Error('offline'); },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
    Blob: class {},
    setInterval: () => 0,
    clearInterval: () => {},
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: (id) => timers.delete(id),
  };
  runInNewContext(readFileSync(join(root, 'client.js'), 'utf8'), sandbox);

  assert.equal(loaded.id, 'dsh-stock-market');
  const plugin = loaded.factory((name) => {
    if (name === 'react') return React;
    if (name === 'react-dom') return { createPortal: (element) => element };
    throw new Error(`unexpected require ${name}`);
  });
  plugin.apply(ctx);
  const render = (row) => {
    cursor = 0;
    const element = row.component(row.inject());
    element.args[3].args[1].ref.current = anchor;
    return element;
  };
  const flushTimers = () => {
    for (const [id, run] of timers) {
      timers.delete(id);
      run();
    }
  };
  return { registrations, plugin, render, flushTimers, effects, listeners };
}

test('module loader 工厂与槽位注册的契约', () => {
  const { registrations, plugin } = boot();
  assert.deepEqual(Array.from(plugin.inject), ['slots']);
  assert.deepEqual(registrations.map((row) => row.name).sort(), [
    'conversation.input.left',
    'settings.section',
  ]);
  const launcher = registrations.find((row) => row.name === 'conversation.input.left');
  assert.equal(launcher.id, 'dsh-stock-market');
  const [, , , button] = launcher.component(launcher.inject()).args;
  assert.equal(button.args[1]['aria-label'], '股票');
  const settings = registrations.find((row) => row.name === 'settings.section');
  assert.equal(settings.id, 'dsh-stock-market');
  assert.equal(typeof settings.label, 'string');
});

test('组件在最小状态下渲染成元素树而不抛错', () => {
  const { registrations } = boot();
  for (const row of registrations) {
    assert.equal(typeof row.component, 'function', `${row.name} 没有组件`);
    const injected = typeof row.inject === 'function' ? row.inject() : {};
    const element = row.component(injected);
    assert.ok(element !== null && typeof element === 'object');
  }
});

test('悬停预览、移开收起，点击打开独立行情弹窗', () => {
  const { registrations, render, flushTimers } = boot({ interactive: true });
  const launcher = registrations.find((row) => row.name === 'conversation.input.left');
  const getButton = () => render(launcher).args[3].args[1];
  const getPanel = () => render(launcher).args[4];

  assert.equal(getPanel(), null);
  getButton().onPointerEnter();
  assert.equal(getPanel().args[0].name, 'QuotePreview');
  getButton().onPointerLeave();
  getPanel().args[1].onPointerEnter();
  flushTimers();
  assert.equal(getPanel().args[0].name, 'QuotePreview');
  getPanel().args[1].onPointerLeave();
  flushTimers();
  assert.equal(getPanel(), null);

  getButton().onPointerEnter();
  getButton().onClick();
  getButton().onPointerLeave();
  assert.equal(getPanel().args[0].name, 'QuoteFlyout');
  assert.ok(getPanel().args[1].position.bottom > 0);
  assert.equal(getButton()['aria-expanded'], true);
  getPanel().args[1].close();
  assert.equal(getPanel(), null);
});

test('管理弹窗外部点击关闭，内部和入口点击交给各自的控件', () => {
  const { registrations, render, effects, listeners } = boot({ interactive: true });
  const launcher = registrations.find((row) => row.name === 'conversation.input.left');
  render(launcher).args[3].args[1].onClick();
  const [Flyout, props] = render(launcher).args[4].args;
  effects.length = 0;
  const flyout = Flyout(props);
  const popup = {};
  flyout.args[1].ref.current = popup;
  const cleanups = effects.map((effect) => effect());
  const pointerDown = listeners.get('pointerdown');
  pointerDown({ composedPath: () => [popup] });
  assert.ok(render(launcher).args[4]);
  pointerDown({ composedPath: () => [props.trigger.current] });
  assert.ok(render(launcher).args[4]);
  pointerDown({ composedPath: () => [{}] });
  assert.equal(render(launcher).args[4], null);
  cleanups.forEach((cleanup) => cleanup?.());
  assert.equal(listeners.has('pointerdown'), false);
});
