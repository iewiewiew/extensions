import { relative } from 'node:path';
import { catalog, plugin, cli, plan, apply, check, latest, compare, root } from './plugins.mjs';

cli(() => {
  const [id = 'list', action, flag, ...extra] = process.argv.slice(2);
  if (id === 'list' && !action) {
    for (const p of catalog()) console.log(p.id.padEnd(28), p.version.padEnd(10), p.tag);
    return;
  }
  check(
    action && (!flag || flag === '--dry-run') && !extra.length,
    '用法: version.mjs <平台/插件> <patch|minor|major|X.Y.Z|sync> [--dry-run]',
  );
  const p = plugin(id);
  const { v, changes } = plan(p, action);
  const last = latest(p);
  check(action === 'sync' || !last || compare(v, last) > 0, '目标版本未超过已有标签 ' + last);
  console.log(p.version + ' → ' + v + '   ' + p.prefix + '-v' + v);
  for (const { path } of changes) console.log(relative(root, path));
  if (!flag) apply(changes);
});
