/** 测试公共装配：假 ctx 与临时状态文件路径。 */
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply } from '../index.js';

/** 组装一份只提供 connection/credentials 的假 ctx，够路由用到即可。 */
export function hostContext({ credentials, config } = {}) {
  let route;
  const ctx = {
    get: name => (name === 'credentials' ? credentials : undefined),
    inject(services, mount) {
      assert.deepEqual(services, ['connection']);
      mount({ connection: { fetch: { register(value) { route = value; } } } });
    },
  };
  apply(ctx, { cacheDirectory: null, ...config });
  return () => route;
}

/** 每个用例独立的 state.json，避免相互覆盖。 */
export async function tempStatePath() {
  return join(await mkdtemp(join(tmpdir(), 'dsh-gitee-')), 'state.json');
}
