/**
 * 凭据：Gitee 私人令牌记录。
 *
 * 令牌只走凭据服务的 record 空间 `<scope>/<id>`（gitee/token）。
 * 不用 CredentialRef（环境变量名那一半）：ref 在存储为空时会回退到进程环境与
 * .env 文件，正是本插件要摆脱的来源；record 空间没有回退层，有没有值就是唯一事实，
 * 所以「用户在页面保存」是令牌唯一的来源。
 */
import { GiteeError } from './gitee.js';

export const TOKEN_KEY = 'gitee/token';

function credentialsOf(ctx) {
  const service = typeof ctx?.get === 'function' ? ctx.get('credentials') : undefined;
  return service && typeof service.readRecord === 'function' ? service : undefined;
}

export async function readToken(ctx) {
  const service = credentialsOf(ctx);
  if (!service) return '';
  try {
    const record = await service.readRecord(TOKEN_KEY);
    return record?.kind === 'api-key' && typeof record.key === 'string' ? record.key.trim() : '';
  } catch {
    // 凭据服务读失败和「用户没保存令牌」是两件事：前者应报错，不能让页面误显示未配置。
    throw new GiteeError('无法读取 DSH 凭据存储，请检查凭据服务后重试。', 503);
  }
}

export async function writeToken(ctx, token) {
  const service = credentialsOf(ctx);
  if (!service || typeof service.modifyRecord !== 'function') {
    throw new GiteeError('当前环境没有可用的凭据存储，无法保存 Gitee 令牌。', 501);
  }
  await service.modifyRecord(TOKEN_KEY, async () => ({ kind: 'api-key', key: token }));
}

export async function removeToken(ctx) {
  const service = credentialsOf(ctx);
  if (service && typeof service.deleteRecord === 'function') await service.deleteRecord(TOKEN_KEY);
}
