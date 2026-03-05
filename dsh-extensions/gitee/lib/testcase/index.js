import { mkdir, readFile, writeFile, rename, mkdtemp, unlink, realpath, stat } from 'node:fs/promises';
import { join, isAbsolute, dirname, basename } from 'node:path';
import { homedir } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GiteeError, isRepo } from '../gitee.js';
import { buildDiffText, buildPrompt, parseModelOutput, renderMarkdown, renderCsv, summarizeFiles } from './cases.js';

import { complete, configure } from './model.js';
import { readFileSync } from 'node:fs';

const issueSkill = readFileSync(new URL('../../skills/analyze-requirement-generate-testcase/SKILL.md', import.meta.url), 'utf8');
const pullSkill = readFileSync(new URL('../../skills/analyze-pr-diff-generate-testcase/SKILL.md', import.meta.url), 'utf8');
const exec = promisify(execFile);
const fail = message => { throw new GiteeError(message, 400); };
const hash = text => createHash('sha256').update(text).digest('hex');
const local = { mode: 0o600, flag: 'wx' };
const redact = text => text.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi, '[已隐藏]')
  .replace(/(password|secret|token|api[_-]?key|authorization)["']?\s*[:=]\s*[^\n]+/gi, '$1=[已隐藏]')
  .replace(/\b(?:sk-|ghp_)[\w-]{16,}/g, '[已隐藏]');

async function desktop() {
  try {
    if (process.platform === 'win32') return (await exec('powershell.exe', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"])).stdout.trim();
    if (process.platform === 'linux') return (await exec('xdg-user-dir', ['DESKTOP'])).stdout.trim();
  } catch { /* 无桌面服务时使用主目录 */ }
  return join(homedir(), 'Desktop');
}

async function pickFolder() {
  const [cmd, args] = process.platform === 'darwin'
    ? ['osascript', ['-e', 'POSIX path of (choose folder with prompt "选择测试用例输出目录")']]
    : process.platform === 'win32'
      ? ['powershell.exe', ['-NoProfile', '-STA', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; $f=New-Object Windows.Forms.FolderBrowserDialog; if($f.ShowDialog() -eq "OK"){$f.SelectedPath}']]
      : ['zenity', ['--file-selection', '--directory']];
  try { return (await exec(cmd, args)).stdout.trim(); }
  catch (e) { if (e.code === 1) return ''; fail('无法调起目录选择器，请手动填写绝对路径。'); }
}

async function writable(path) {
  if (!isAbsolute(path) || path.includes('\0')) fail('请填写绝对路径，或留空使用桌面目录。');
  try {
    await mkdir(path, { recursive: true, mode: 0o700 });
    const probe = join(path, '.gitee-' + randomUUID());
    await writeFile(probe, '', local);
    await unlink(probe);
    return await realpath(path);
  } catch { fail('目录不可写，请检查路径和文件夹权限。'); }
}

async function json(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; fail('无法读取本地用例配置或历史记录。'); }
}

async function save(path, value) {
  const tmp = path + '.' + randomUUID();
  await writeFile(tmp, JSON.stringify(value, null, 2), local);
  await rename(tmp, path);
}

async function generate(ctx, selection, pr, files, customPrompt, config, request) {
  const issue = pr.kind === 'issue';
  const summary = summarizeFiles(files);
  const diff = buildDiffText(files);
  if (!issue && (!files.some(file => file.patch) || !diff.text.includes('diff --git'))) fail('未获取到可分析的文本差异。');
  const { system, prompt } = buildPrompt({ pr, files, diffText: diff.text, summary, customPrompt, maxCases: 12, skillBrief: issue ? issueSkill : pullSkill });
  let best;
  for (let attempt = 0; attempt < 2; attempt++) {
    let text = '';
    const options = { ...selection, system, maxTokens: 8192, signal: AbortSignal.timeout(180000),
      messages: [{ role: 'user', content: [{ type: 'text', text: redact(prompt) }] }] };
    if (config.address) text = await complete(ctx, config, options, request);
    else for await (const chunk of ctx.get('llm').stream(options)) {
      if (chunk.type === 'text-delta') text += chunk.text;
      if (chunk.type === 'finish' && chunk.failure) fail('模型调用失败，请检查 Harness 模型授权和额度。');
    }
    if (!text.trim()) fail('模型未返回文本，请检查模型设置。');
    try {
      const result = parseModelOutput(text);
      if (!result.partial || !best || result.cases.length > best.cases.length) best = result;
      if (!result.partial) break;
    } catch { if (attempt && !best) fail('未获取有效用例，请重新生成。'); }
  }
  return { ...best, stats: summary, truncated: issue ? pr.body.length > 60000 : diff.truncated || files.length >= 1000 };
}

// 历史随输出目录保存。旧索引只读，按原文件所在目录导入，避免跨目录混入记录。
export async function loadHistory(directory, outputDir, owner) {
  const root = await realpath(outputDir).catch(() => outputDir);
  const index = join(root, '.gitee-cases-' + owner + '.json');
  let rows = await json(index, null);
  if (rows === null) {
    const legacy = await json(join(directory, 'cases-' + owner + '.json'), []);
    rows = [];
    for (const row of legacy) {
      if (typeof row?.path !== 'string' || (dirname(row.path) !== root && dirname(row.path) !== outputDir)) continue;
      if ((await stat(join(row.path, '测试用例.md')).catch(() => null))?.isFile()) rows.push(row);
    }
    if (rows.length) await save(index, rows);
  }
  if (!Array.isArray(rows)) fail('无法读取测试用例历史记录。');
  // 用户可能整体移动输出目录，按当前目录还原每个用例文件夹的位置。
  const history = rows.filter(row => typeof row?.path === 'string' && !['', '.', '..'].includes(basename(row.path)))
    .map(row => ({ ...row, path: join(root, basename(row.path)) }));
  return { index, history };
}

export function createTestcases(ctx, directory, request = fetch) {
  const config = join(directory, 'testcase.json');
  const tasks = new Map();
  const defaultDir = desktop().then(path => join(path || join(homedir(), 'Desktop'), 'gitee-testcase'));
  return async function handle(body, api) {
    const fallback = await defaultDir;
    const saved = await json(config, {});
    const outputDir = saved.outputDir || fallback;
    if (body.action === 'case.model') {
      const next = await configure(ctx, body, saved);
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await save(config, { outputDir: saved.outputDir, ...next });
      if (saved.credential && saved.credential !== next.credential) {
        await ctx.get('credentials').deleteRecord(saved.credential);
      }
      return handle({ action: 'case.settings' }, api);
    }
    const selection = ctx.get('agentDefaultModel')?.currentSelection?.() ?? {};
    const { provider, model } = saved.address ? { provider: saved.address, model: saved.model } : selection;
    const ready = Boolean(provider && model && (saved.address || ctx.get('llm')?.stream));
    if (body.action === 'case.settings') return { outputDir, fallback, model, provider, ready, address: saved.address, hasKey: Boolean(saved.credential) };
    if (body.action === 'case.pick') return { path: await pickFolder() };
    if (body.action === 'case.save') {
      const raw = String(body.path ?? '').trim().replace(/^~[\\/]/, homedir() + '/');
      const path = await writable(raw || fallback);
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await save(config, { ...saved, outputDir: raw ? path : '' });
      return { outputDir: raw ? path : fallback };
    }
    const owner = hash(await api.whoami());
    const { index, history } = await loadHistory(directory, outputDir, owner);
    const current = tasks.get(owner);
    const task = current?.index === index ? current.job : undefined;
    if (body.action === 'case.list') return { history, task, outputDir, model, provider, ready };
    if (body.action === 'case.read' || body.action === 'case.open') {
      const entry = history.find(row => row.id === body.id);
      const path = entry?.path || (!body.id && body.action === 'case.open' ? await writable(outputDir) : null);
      if (!path || !isAbsolute(path) || !(await stat(path).catch(() => null))?.isDirectory()) fail('输出目录已移动或删除。');
      if (body.action === 'case.open') {
        const command = { darwin: 'open', win32: 'explorer.exe' }[process.platform] || 'xdg-open';
        await exec(command, [path]).catch(() => fail('无法打开目录，请复制路径手动打开。'));
        return { ok: true };
      }
      const markdown = await readFile(join(path, '测试用例.md'), 'utf8').catch(() => fail('无法读取测试用例.md。'));
      return { entry, markdown };
    }
    const kind = body.kind ?? 'pull';
    const issue = kind === 'issue';
    const validNumber = issue ? /^[a-z0-9]{1,64}$/i : /^[1-9]\d{0,14}$/;
    if (body.action !== 'case.generate' || (!issue && kind !== 'pull') || !isRepo(body.repo) ||
        (typeof body.number !== 'string' && !Number.isSafeInteger(body.number)) || !validNumber.test(body.number)) fail('请选择有效的 PR 或 Issue。');
    if (!ready) fail('当前 Harness 未配置可用的默认模型。');
    if (body.model !== model || body.provider !== provider) fail('模型已变化，请刷新后重新确认。');
    if (current?.job.running) fail('已有生成任务正在运行。');
    const repo = body.repo;
    const number = String(body.number);
    const customPrompt = String(body.prompt || '').slice(0, 1000);
    const job = { running: true, kind, status: issue ? '正在读取 Issue 需求' : '正在读取 PR 差异', repo, number };
    tasks.set(owner, { index, job });
    // 与页面请求解耦，切换菜单不会中断模型输出。
    async function run() {
      const root = await writable(outputDir);
      const pr = issue ? await api.issue(repo, number) : await api.pull(repo, number, undefined, true);
      if (issue && !pr.body && !customPrompt.trim()) fail('Issue 正文为空，请在补充要求中填写需求。');
      const revision = issue ? hash(JSON.stringify([pr.title, pr.body])) : pr.sha;
      const skill = issue ? issueSkill : pullSkill;
      const key = hash(JSON.stringify([repo, number, revision, provider, model, customPrompt, root, skill]));
      const previous = history.find(row => row.key === key && !row.partial);
      if (!body.force && revision && previous && await stat(join(previous.path, '测试用例.md')).catch(() => null)) {
        job.id = previous.id;
        job.status = issue ? '已复用相同需求的用例' : '已复用相同提交的用例';
        return;
      }
      const files = issue ? [] : await api.pullFiles(repo, number);
      if (!issue && (await api.pull(repo, number, undefined, true)).sha !== pr.sha) fail('PR 已更新，请重新生成。');
      job.status = '正在生成测试用例';
      const result = await generate(ctx, { provider, model }, pr, files, customPrompt, saved, request);
      const generatedAt = new Date().toISOString();
      const path = await mkdtemp(join(root, repo.replaceAll('/', '-') + (issue ? '-Issue' : '-PR') + number + '-' + generatedAt.slice(0,19).replaceAll(':', '') + '-'));
      const entry = { id: randomUUID(), key, path, kind, repo, number, title: pr.title, sha: pr.sha, model, provider, generatedAt,
        count: result.cases.length, partial: result.partial, truncated: result.truncated, summary: result.summary };
      const markdown = renderMarkdown({ pr, cases: result.cases, summary: { ...result.stats, text: result.summary }, provider, model, generatedAt });
      await writeFile(join(path, '测试用例.md'), markdown, local);
      await writeFile(join(path, '测试用例.csv'), renderCsv(result.cases), local);
      await save(join(path, 'meta.json'), entry);
      await save(index, [entry, ...history]);
      job.id = entry.id;
      job.status = '生成完成';
    }
    run().catch(error => {
      job.error = error instanceof GiteeError ? error.message : '生成失败，请检查模型配置和目录权限。';
    }).finally(() => { job.running = false; });
    return { ...job };
  };
}
