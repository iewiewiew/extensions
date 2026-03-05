import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { plugin, root, read, check, cli } from './plugins.mjs';
import { validate } from './checks.mjs';

function build(p, out) {
  const { dir, platform, version, prefix } = p;
  const run = (command, ...args) => execFileSync(command, args, { cwd: dir, stdio: 'inherit' });
  const capture = (command, ...args) =>
    execFileSync(command, args, { cwd: dir, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const ext = { idea: 'zip', chrome: 'zip', vscode: 'vsix', openidea: 'oiplugin', dsh: 'tgz' }[platform];
  let file = prefix + '-' + version + '.' + ext;
  if (platform === 'openidea') {
    const id = read(join(dir, p.manifest)).match(/^id = "([^"]+)"/m)?.[1];
    check(/^[\w.-]+$/.test(id), '无效插件 ID');
    file = id + '-' + version + '.oiplugin';
  }
  const path = join(out, file);
  switch (platform) {
    case 'openidea':
      run('cargo', 'test', '--locked');
      run('openidea-plugin', 'build');
      run('openidea-plugin', 'pack', '.', '--out', path);
      run('openidea-plugin', 'check', path);
      break;
    case 'chrome': {
      const files = capture('git', 'ls-files', '-z', '--', '.')
        .split('\0')
        .filter((f) =>
          /^(manifest\.json|popup\.(css|js|html)|(assets|icons|popup|shared|background|rules)\/.+\.(js|css|html|json|svg|png|webp|jpg|jpeg|gif|woff2?))$/.test(
            f,
          ),
        );
      for (const f of files.filter((f) => f.endsWith('.js'))) run('node', '--check', f);
      if (existsSync(join(dir, 'tests'))) run('node', '--test');
      const m = JSON.parse(read(join(dir, p.manifest)));
      const refs = [
        m.action?.default_popup,
        m.background?.service_worker,
        ...Object.values(m.icons || {}),
        ...Object.values(m.action?.default_icon || {}),
        ...(m.declarative_net_request?.rule_resources || []).map((r) => r.path),
      ];
      for (const f of refs.filter(Boolean)) check(files.includes(f), '缺少已跟踪资源 ' + f);
      run('zip', '-q', '-X', path, ...files);
      break;
    }
    case 'vscode': {
      const pkg = JSON.parse(read(join(dir, 'package.json')));
      if (pkg.scripts?.test) run('npm', 'test');
      else run('node', '--check', pkg.main);
      run('vsce', 'package', '--out', path);
      check(
        JSON.parse(capture('unzip', '-p', path, 'extension/package.json')).version === version,
        'VSIX 版本不符',
      );
      break;
    }
    case 'idea':
      run('./gradlew', 'test', 'buildPlugin');
      copyFileSync(join(dir, 'build/distributions', p.name + '-' + version + '.zip'), path);
      break;
    case 'dsh':
      run('npm', 'test');
      run('npm', 'pack', '--ignore-scripts', '--pack-destination', out);
      check(
        JSON.parse(capture('tar', '-xOf', path, 'package/package.json')).version === version,
        'TGZ 版本不符',
      );
      break;
  }
  if (ext !== 'tgz') run('unzip', '-tq', path);
  const entries = capture(...(ext === 'tgz' ? ['tar', '-tzf', path] : ['unzip', '-Z1', path]))
    .trim()
    .split('\n');
  check(
    entries.every(
      (f) => !/(^|\/)(\.env|\.git|\.DS_Store|\.npmrc|\.\.)(\/|$)|\.(pem|key|vsix|oiplugin)$/.test(f),
    ),
    '安装包包含不应分发的文件',
  );
  if (platform === 'chrome' || platform === 'openidea') {
    check(capture('unzip', '-p', path, p.manifest) === read(join(dir, p.manifest)), '包内清单不匹配');
  }
  return file;
}

cli(() => {
  const [id, flag, ...extra] = process.argv.slice(2);
  check(
    [undefined, '--dry-run', '--strict'].includes(flag) && !extra.length,
    '用法: release.mjs <平台/插件> [--dry-run|--strict]',
  );
  const p = plugin(id);
  const { body, warnings } = validate(p);
  const preview =
    [
      '# ' + p.title + ' v' + p.version,
      '预期标签 `' + p.tag + '`',
      body,
      ...warnings.map((w) => '注意：' + w),
    ].join('\n\n') + '\n';
  console.log(preview);
  check(flag !== '--strict' || !warnings.length, '请先修复发布检查警告');
  if (flag === '--dry-run') return;
  const parent = join(root, 'release-artifacts');
  mkdirSync(parent, { recursive: true });
  const out = mkdtempSync(join(parent, p.tag + '-'));
  const file = build(p, out);
  const digest = createHash('sha256')
    .update(readFileSync(join(out, file)))
    .digest('hex');
  writeFileSync(join(out, 'SHA256SUMS'), digest + '  ' + file + '\n');
  writeFileSync(join(out, 'RELEASE.md'), preview + '\n本地构建文件 `' + file + '`\n');
  console.log('本地校验包已生成，未创建标签、签名或发布。', out);
});
