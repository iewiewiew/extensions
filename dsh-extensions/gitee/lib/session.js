/**
 * 每个令牌一份的会话态：短 TTL 缓存 + 全局限流。
 *
 * 只放账号、仓库这类相对稳定的元数据；PR/Issue 列表的缓存由路由层按完整查询键
 * 控制，过期与手动刷新都在那里决定，避免两处 TTL 互相打架。
 */
export function createSession() {
  const values = new Map();
  const enterprises = new Map();
  let active = 0;
  let bulk = 0;
  const waiters = [];

  function drain() {
    while (active < 6) {
      const index = waiters.findIndex(job => !job.background || bulk < 4);
      if (index < 0) return;
      const [job] = waiters.splice(index, 1);
      active++;
      if (job.background) bulk++;
      job.resolve();
    }
  }

  /** 同时最多 6 个上游请求，防止一屏待办打出几十条连接被 Gitee 限流。 */
  async function limit(fn, background = false, signal) {
    signal?.throwIfAborted();
    let cancel;
    await new Promise((resolve, reject) => {
      const job = { resolve, background };
      cancel = () => {
        const index = waiters.indexOf(job);
        if (index < 0) return;
        waiters.splice(index, 1);
        reject(signal.reason);
      };
      signal?.addEventListener('abort', cancel, { once: true });
      waiters.push(job);
      drain();
    });
    signal?.removeEventListener('abort', cancel);
    try {
      signal?.throwIfAborted();
      return await fn();
    } finally {
      active -= 1;
      if (background) bulk--;
      drain();
    }
  }

  async function cached(key, ttl, fn) {
    const hit = values.get(key);
    if (hit && Date.now() - hit.at < ttl) return hit.value;
    const value = await fn();
    values.set(key, { at: Date.now(), value });
    return value;
  }

  return {
    enterprises,
    limit,
    cached,
    forget(key) { values.delete(key); },
    clear() { values.clear(); enterprises.clear(); },
  };
}
