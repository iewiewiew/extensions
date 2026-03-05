import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { apply, catalog, compare, nextVersion, notes, plan, read } from './plugins.mjs';

test('版本递增、显式版本和非法输入', () => {
  for (const [action, v] of Object.entries({
    patch: '1.9.10',
    minor: '1.10.0',
    major: '2.0.0',
    '3.0.0': '3.0.0',
  }))
    assert.equal(nextVersion('1.9.9', action), v);
  for (const bad of ['v2.0.0', '1.0.0', '1.9.9', '01.0.0', '1.10', '1.10.0-beta', '../x'])
    assert.throws(() => nextVersion('1.9.9', bad));
  assert.ok(compare('0.10.0', '0.9.9') > 0);
});

test('插件标识唯一且不重复平台名', () => {
  const all = catalog();
  assert.equal(new Set(all.map((p) => p.tag)).size, all.length);
  assert.equal(all.find((p) => p.id === 'vscode/calendar').prefix, 'vscode-calendar');
  assert.equal(all.find((p) => p.id === 'openidea/gitee').prefix, 'openidea-gitee');
});

for (const p of catalog())
  test(p.id + ' 在临时目录升级，检查版本、锁文件和日志', (t) => {
    const tmp = mkdtempSync(join(tmpdir(), 'extensions-version-'));
    t.after(() => rmSync(tmp, { recursive: true, force: true }));
    const dir = join(tmp, p.platform + '-extensions', p.name);
    for (const f of [
      p.manifest,
      'Cargo.toml',
      'Cargo.lock',
      'package-lock.json',
      'release/awesome-dsh-plugin.yml',
    ]) {
      if (!existsSync(join(p.dir, f))) continue;
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      copyFileSync(join(p.dir, f), join(dir, f));
    }
    const log = join(dir, 'CHANGELOG.md');
    writeFileSync(log, '## [Unreleased]\n\n- 修复 "测试"\n\n## [' + p.version + ']\n\n- 旧版本\n');
    const { changes, v } = plan(catalog(tmp)[0], 'patch');
    assert.equal(catalog(tmp)[0].version, p.version);
    apply(changes);
    const updated = catalog(tmp)[0];
    assert.equal(updated.version, v);
    assert.equal(notes(read(log), v), '- 修复 "测试"');
    assert.equal(notes(read(log), p.version), '- 旧版本');
    assert.equal(plan(updated, 'sync').changes.length, 0);
    if (p.platform === 'vscode') {
      const lock = JSON.parse(read(join(dir, 'package-lock.json')));
      assert.equal(lock.packages[''].version, v);
      assert.equal(lock.version, v);
    }
    if (p.platform === 'openidea') {
      const crate = read(join(dir, 'Cargo.toml')).match(/^name = "(.+)"/m)[1];
      assert.ok(read(join(dir, 'Cargo.lock')).includes('name = "' + crate + '"\nversion = "' + v + '"'));
    }
    if (p.platform === 'dsh')
      assert.ok(
        read(join(dir, 'release/awesome-dsh-plugin.yml')).includes(
          updated.tag + '/' + p.prefix + '-' + v + '.tgz',
        ),
      );
  });
