import { randomUUID } from 'node:crypto';
import { GiteeError } from '../gitee.js';

function invalid(message) { throw new GiteeError(message, 400); }

export async function configure(ctx, body, previous) {
  if (body.mode === 'default') return {};
  if (body.mode !== 'custom') invalid('请选择模型来源。');
  let url;
  try { url = new URL(body.address); } catch { invalid('请输入有效的模型地址。'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.hash) {
    invalid('地址请使用 HTTPS 或本机 HTTP，不含凭据、查询参数或片段。');
  }
  const address = url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  const model = String(body.model || '').trim();
  if (!model || /[\r\n]/.test(model)) invalid('请填写模型名称。');
  const key = String(body.key || '').trim();
  // 换地址时禁止把旧密钥带到新服务。
  let credential = previous.address === address && !body.clearKey ? previous.credential : undefined;
  if (key) {
    if (!/^[!-~]+$/.test(key)) invalid('API Key 格式无效。');
    credential = 'gitee/model-' + randomUUID();
    const store = ctx.get('credentials');
    if (!store?.modifyRecord) invalid('无法保存模型密钥，请检查 Harness 凭据服务。');
    await store.modifyRecord(credential, async () => ({ kind: 'api-key', key }));
  }
  return { address, model, credential };
}

export async function complete(ctx, config, options, request = fetch) {
  const { address, model, credential } = config;
  const headers = { 'Content-Type': 'application/json' };
  if (credential) {
    const record = await ctx.get('credentials')?.readRecord(credential);
    if (!record?.key) invalid('请重新保存模型 API Key。');
    headers.Authorization = 'Bearer ' + record.key;
  }
  const response = await request(address + '/chat/completions', {
    method: 'POST', headers, redirect: 'error', signal: options.signal,
    body: JSON.stringify({ model, stream: false, max_tokens: options.maxTokens, messages: [
      { role: 'system', content: options.system },
      { role: 'user', content: options.messages[0].content[0].text },
    ] }),
  }).catch(() => invalid('无法连接自定义模型，请检查地址和网络。'));
  if (!response.ok) invalid('自定义模型请求失败（HTTP ' + response.status + '），请检查地址、模型和密钥。');
  const result = await response.json().catch(() => null);
  const content = result?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') invalid('请确认模型兼容 Chat Completions 接口。');
  return content;
}
