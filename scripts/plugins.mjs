import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const read = (file) => readFileSync(file, 'utf8');
export function check(condition, message) {
  if (!condition) throw new Error(message);
}
export function cli(run) {
  try {
    run();
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
const platforms = {
  chrome: ['Chrome', 'manifest.json'],
  vscode: ['VSCode', 'package.json'],
  idea: ['IntelliJ IDEA', 'gradle.properties'],
  openidea: ['OpenIDEA', 'plugin.toml'],
  dsh: ['DSH', 'package.json'],
};
const names = {
  'stock-market': '股票行情',
  'test-toolkit': '测试工具集',
  wangmanyu: '曼昱加油站',
  'vscode-calendar': 'Calendar',
  gitee: 'Gitee',
  'markdown-to-image': 'Markdown 长图',
};
export function catalog(base = root) {
  const plugins = [];
  for (const [platform, [label, manifest]] of Object.entries(platforms)) {
    const parent = join(base, platform + '-extensions');
    if (!existsSync(parent)) continue;
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      const name = entry.name;
      if (!entry.isDirectory() || name.startsWith('.')) continue;
      check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name), '无效目录名 ' + name);
      const slug = name.replace(new RegExp('^' + platform + '-'), '');
      const prefix = platform + '-' + slug;
      check(!plugins.some((p) => p.prefix === prefix), '重复标签前缀 ' + prefix);
      const dir = join(parent, name);
      const source = read(join(dir, manifest));
      const version = manifest.endsWith('.json')
        ? JSON.parse(source).version
        : source.match(/^version\s*=\s*"?([\d.]+)"?\s*$/m)?.[1];
      parse(version);
      const id = platform + '/' + slug;
      plugins.push({
        id,
        platform,
        name,
        dir,
        manifest,
        version,
        prefix,
        title: '[' + label + '] ' + (names[name] || name),
        tag: prefix + '-v' + version,
      });
    }
  }
  return plugins;
}
export function plugin(id) {
  const p = catalog().find((p) => p.id === id);
  check(p, '请选择有效插件，运行 node scripts/version.mjs list 查看');
  return p;
}
function parse(v) {
  check(
    typeof v === 'string' &&
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v) &&
      v.split('.').every((x) => Number.isSafeInteger(+x)),
    '无效版本号 ' + v,
  );
  return v.split('.').map(Number);
}
export function compare(a, b) {
  const x = parse(a),
    y = parse(b);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
export function nextVersion(old, action) {
  const parts = parse(old);
  const i = ['major', 'minor', 'patch'].indexOf(action);
  const v = i < 0 ? action : parts.map((n, j) => (j < i ? n : j === i ? n + 1 : 0)).join('.');
  check(compare(v, old) > 0, '新版本必须大于 ' + old);
  return v;
}
export function latest(p) {
  const prefix = p.prefix + '-v';
  const tags = execFileSync('git', ['tag', '--list', prefix + '*'], { cwd: root, encoding: 'utf8' });
  return tags
    .trim()
    .split('\n')
    .map((t) => t.slice(prefix.length))
    .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
    .sort(compare)
    .at(-1);
}
export function notes(text, version) {
  const parts = text.split(/^##\s+\[([^\]]+)\][^\n]*$/gm);
  const i = parts.findIndex((s, i) => i % 2 && s === version);
  return i < 0 ? '' : parts[i + 1].trim();
}

// 仅修改清单及锁文件的根包，保留依赖版本、缩进与注释。
export function plan(p, action) {
  const sync = action === 'sync';
  const v = sync ? p.version : nextVersion(p.version, action);
  if (p.platform === 'chrome')
    check(parse(v).every((n) => n <= 65535) && v !== '0.0.0', 'Chrome 版本超出范围');
  const changes = [];
  function edit(file, transform) {
    const path = join(p.dir, file);
    const original = read(path);
    const updated = transform(original);
    if (original !== updated) changes.push({ path, original, updated });
  }
  function replace(text, pattern, value) {
    check(pattern.test(text), '找不到待同步字段 ' + pattern);
    return text.replace(pattern, (_, prefix) => prefix + value);
  }
  const jsonVersion = /^(  "version"\s*:\s*")[^"]+/m;
  const tomlVersion = /^(version\s*=\s*")[^"]+/m;
  let pending;
  if (!sync) {
    edit('CHANGELOG.md', (text) => {
      pending = notes(text, 'Unreleased') || '- 待填写更新说明';
      check(
        /^## \[Unreleased\]$/m.test(text) && !text.includes('## [' + v + ']'),
        '请检查 CHANGELOG.md 的 Unreleased 标题和目标版本',
      );
      return text.replace(
        /^## \[Unreleased\]$/m,
        () => '## [Unreleased]\n\n## [' + v + ']' + (notes(text, 'Unreleased') ? '' : '\n\n' + pending),
      );
    });
    edit(p.manifest, (text) => {
      if (p.platform === 'openidea') {
        const summary = pending
          .split('\n')
          .filter((s) => s && !s.startsWith('#'))
          .map((s) => s.replace(/^- /, ''))
          .join(' ');
        text = replace(text, /^(change-notes\s*=\s*).*$/m, JSON.stringify(v + ' — ' + summary));
      }
      return replace(
        text,
        p.platform === 'idea'
          ? /^(version=)[\d.]+/m
          : p.platform === 'openidea'
            ? tomlVersion
            : jsonVersion,
        v,
      );
    });
  }
  if (p.platform === 'openidea') {
    const crate = read(join(p.dir, 'Cargo.toml')).match(/^name = "([\w-]+)"/m)?.[1];
    check(crate, 'Cargo.toml 缺少包名');
    edit('Cargo.toml', (s) => replace(s, tomlVersion, v));
    edit('Cargo.lock', (s) =>
      replace(s, new RegExp('^(name = "' + crate + '"\\r?\\nversion = ")[^"]+', 'm'), v),
    );
  }
  if (existsSync(join(p.dir, 'package-lock.json'))) {
    edit('package-lock.json', (s) =>
      replace(replace(s, jsonVersion, v), /("packages":\s*\{\s*"":\s*\{[^{}]*?"version":\s*")[^"]+/, v),
    );
  }
  if (p.platform === 'dsh') {
    const file = p.prefix + '-' + v + '.tgz';
    edit('release/awesome-dsh-plugin.yml', (s) =>
      replace(s, /^(tarball: .*\/releases\/download\/).*$/m, p.prefix + '-v' + v + '/' + file),
    );
  }
  return { v, changes };
}
export function apply(changes) {
  const written = [];
  try {
    for (const item of changes) {
      check(read(item.path) === item.original, '文件已变化 ' + item.path);
      written.push(item);
      writeFileSync(item.path, item.updated);
    }
  } catch (err) {
    for (const item of written) writeFileSync(item.path, item.original);
    throw err;
  }
}
