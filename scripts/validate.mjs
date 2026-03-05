import { catalog, plugin, cli, check } from './plugins.mjs';
import { validate } from './checks.mjs';

cli(() => {
  const [id = 'all', flag, ...extra] = process.argv.slice(2);
  check(
    (!flag || flag === '--strict') && !extra.length,
    '用法: validate.mjs [all|平台/插件] [--strict]',
  );
  for (const p of id === 'all' ? catalog() : [plugin(id)]) {
    try {
      const { warnings } = validate(p);
      console.log(p.tag, warnings.join('，') || '通过');
      if (flag && warnings.length) process.exitCode = 1;
    } catch (err) {
      console.error(p.id, err.message);
      process.exitCode = 1;
    }
  }
});
