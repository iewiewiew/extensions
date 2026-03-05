import { join } from 'node:path';
import { read, check, latest, compare, notes, plan } from './plugins.mjs';

export function validate(p) {
  const drift = plan(p, 'sync').changes;
  check(!drift.length, '版本不一致，运行 node scripts/version.mjs ' + p.id + ' sync');
  check(read(join(p.dir, 'README.md')).trim(), 'README.md 为空');
  const log = read(join(p.dir, 'CHANGELOG.md'));
  const body = notes(log, p.version);
  check(body && /^## \[Unreleased\]$/m.test(log), 'CHANGELOG.md 缺少当前版本内容或 Unreleased');
  const last = latest(p);
  check(!last || compare(p.version, last) >= 0, '版本低于已有标签 ' + last);
  const warnings = [];
  if (
    body.includes('待填写更新说明') ||
    (p.platform === 'openidea' && read(join(p.dir, p.manifest)).includes('待填写更新说明'))
  )
    warnings.push('请补全 CHANGELOG.md 和对应的市场更新说明');
  if (last === p.version) warnings.push('本地已有同名标签，禁止重复发布');
  if (p.platform === 'vscode') {
    const { publisher } = JSON.parse(read(join(p.dir, p.manifest)));
    if (!publisher || publisher.startsWith('your-')) warnings.push('需要配置真实的 VSCode publisher');
  }
  return { body, warnings };
}
