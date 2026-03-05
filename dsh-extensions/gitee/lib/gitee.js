const ORIGIN = 'https://gitee.com';
const PAGE_SIZE = 20;
/** 待办是聚合视图：每类只取一页，10 条足够扫一眼，也少一半响应体。 */
const INBOX_PAGE_SIZE = 10;
const MAX_REPOSITORIES = 20;
/** 角色筛选遇到上游忽略参数时，最多向后补几页，避免把一屏空页放大成几十次请求。 */
const MAX_FILTER_PAGES = 8;
const REPO = /^[\w.-]+(?:\/[\w.-]+)+$/;
const NUMBER = /^[1-9]\d{0,14}$/;

export class GiteeError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

// ------------------------------------------------------------ 标识与引用名校验
function validRepo(repo) {
  return typeof repo === 'string' && REPO.test(repo) && !repo.split('/').some(part => part === '.' || part === '..');
}

/** 仓库标识可用性检查，页面保存仓库列表时复用同一条规则。 */
export function isRepo(repo) {
  return validRepo(repo);
}

/**
 * Git 引用名（分支/标签）校验：先挡掉必然被服务端拒绝的名字。
 * 返回 null 表示可用，否则是可以直接展示给用户的原因。
 */
export function refNameError(name) {
  const value = typeof name === 'string' ? name.trim() : '';
  if (!value) return '名称不能为空。';
  if (value.length > 100) return '名称太长，请控制在 100 个字符以内。';
  if (/[\s~^:?*[\]\\]/.test(value) || value.includes('..') || value.includes('@{')) {
    return '名称包含 Git 引用不允许的字符（空格、~ ^ : ? * [ \\、..、@{）。';
  }
  if (value === '@') return '名称不能是 @。';
  if (value.startsWith('/') || value.endsWith('/') || value.includes('//')) return '名称中的斜杠位置不合法。';
  if (value.startsWith('.') || value.endsWith('.')) return '名称不能以点开头或结尾。';
  if (value.split('/').some(part => part.startsWith('.') || part.endsWith('.lock'))) {
    return '名称的每一段都不能以点开头，也不能以 .lock 结尾。';
  }
  return null;
}

/**
 * 仓库路径保持原样：实测 V5 接受 wei-org-001/aa/bb/repo 这样的嵌套写法（200），
 * 编码成 %2F 反而 404。需要 %2F 与数字项目 id 的是 V8 企业接口，别搬过来。
 */

function list(value) {
  if (!Array.isArray(value)) throw new GiteeError('Gitee 返回了无法识别的列表。');
  return value;
}

// V5 的 html_url 可能仍指向社区版，企业归属以仓库和上级项目组为准。
function enterpriseOf(repo) {
  if (repo?.enterprise?.path) return repo.enterprise.path;
  for (let space = repo?.namespace; space; space = space.parent) {
    if (space.type === 'enterprise' && space.path) return space.path;
  }
  return '';
}

function repoWeb(repo, enterprise) {
  return enterprise ? `https://e.gitee.com/${encodeURIComponent(enterprise)}/repos/${repo}` : `${ORIGIN}/${repo}`;
}

function itemUrl(repo, enterprise, kind, number) {
  if (enterprise && kind === 'issue') return `https://e.gitee.com/${encodeURIComponent(enterprise)}/issues/list?issue=${number}`;
  return `${repoWeb(repo, enterprise)}/${kind === 'pull' ? 'pulls' : 'issues'}/${number}`;
}

// ------------------------------------------------------------ 行投影与企业链接
function projectRow(repo, kind, row, reason, enterprise) {
  const number = String(row.number ?? '');
  if (!(kind === 'pull' ? NUMBER : /^[a-z0-9]+$/i).test(number)) return null;
  return {
    repo, kind, number, reason, title: row.title ?? '',
    created: row.created_at ?? '', state: row.state ?? '',
    author: row.user?.login ?? '',
    enterprise,
    url: /^https:\/\/e\.gitee\.com\//i.test(row.html_url) ? row.html_url : itemUrl(repo, enterprise, kind, number),
  };
}

function byCreated(a, b) {
  return (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0)
    || a.repo.localeCompare(b.repo) || (a.number ?? a.name).localeCompare(b.number ?? b.name);
}

/** 分支 / 标签按提交时间降序：接口没有可靠的创建时间排序参数，投影后在页内排序。 */
function byCommitted(a, b) {
  return (Date.parse(b.committed) || 0) - (Date.parse(a.committed) || 0) || a.name.localeCompare(b.name);
}

async function batches(values, callback) {
  for (let start = 0; start < values.length; start += 6) {
    await Promise.all(values.slice(start, start + 6).map(callback));
  }
}

/**
 * 多仓库归并：每个来源独立翻页，按 byCreated 归并出全局第 N 页。
 * 与单仓库查询并存，只服务「多选仓库」的场景，不改变单仓库的游标语义。
 */
async function mergeRows(sources, number, size, keyOf, refill, signal) {
  const rows = [];
  const seen = new Set();
  const start = (number - 1) * size;
  while (rows.length <= size) {
    signal?.throwIfAborted();
    let next;
    for (const source of sources) {
      if (source.rows.length && (!next || byCreated(source.rows[0], next.rows[0]) < 0)) next = source;
    }
    if (!next) break;
    const row = next.rows.shift();
    const key = keyOf(row);
    if (!seen.has(key)) {
      if (seen.size >= start) rows.push(row);
      seen.add(key);
    }
    if (rows.length <= size) await refill(next);
  }
  return { rows: rows.slice(0, size), more: rows.length > size };
}

/** 通知类型的中文标签，展示在行首，替代 PR/Issue 的编号。 */
const NOTIFICATION_TYPES = {
  issue_new: '新建 Issue',
  pull_request_test: '指派测试',
  pull_request_review: '指派评审',
  note_issue: 'Issue 评论',
  issue_state_change: 'Issue 状态',
  note_pull_request: 'PR 评论',
  pull_request_state_change: 'PR 状态',
  note_commit: '提交评论',
  referer: '@ 提及',
};

/** 账号消息保留企业链接与评论定位。 */
function notificationOf(thread, enterprises) {
  if (thread?.id === undefined || thread?.id === null) return null;
  if (thread.unread !== true || thread.mute === true) return null;
  const links = [thread.html_url, thread.subject?.html_url].filter(value => typeof value === 'string');
  let url = links.find(link => link.startsWith('https://e.gitee.com/'))
    || links.find(link => link.startsWith(ORIGIN + '/')) || ORIGIN + '/notifications';
  const match = url.match(/^https:\/\/gitee\.com\/(.+)\/(pulls|issues)\/([a-z0-9]+)([?#].*)?$/i);
  if (match && validRepo(match[1])) {
    const [, repo, type, number, suffix = ''] = match;
    const enterprise = enterpriseOf(thread.repository) || enterpriseOf(thread.subject?.repository)
      || enterpriseOf(thread) || enterprises.get(repo.toLowerCase());
    if (enterprise) {
      url = itemUrl(repo, enterprise, type === 'pulls' ? 'pull' : 'issue', number);
      url += type === 'issues' ? suffix.replace(/^\?/, '&') : suffix;
    }
  }
  const content = String(thread.content ?? '').split('\n')[0].trim();
  return {
    repo: thread.repository?.full_name || thread.subject?.repository?.full_name || match?.[1] || '', kind: 'notification', number: String(thread.id), reason: '通知',
    title: content.slice(0, 160) || '(无内容)',
    created: thread.created_at || thread.updated_at || '', state: '', author: '',
    typeLabel: NOTIFICATION_TYPES[thread.type] ?? thread.type ?? '通知',
    url,
  };
}

// ------------------------------------------------------------ 客户端与请求层
export function createGitee({
  token, repositories, fetchImpl = fetch, session, background = false, requestSignal,
  maxRepositories = MAX_REPOSITORIES, timeoutMs = 10_000,
}) {
  const configured = [...new Map((Array.isArray(repositories) ? repositories : [])
    .filter(repo => typeof repo === 'string').map(repo => repo.trim()).filter(validRepo)
    .map(repo => [repo.toLowerCase(), repo])).values()];
  const repos = configured.slice(0, maxRepositories);
  const credential = token?.trim();
  // 复用同一账号已加载的仓库归属，列表缺字段时无需逐条请求仓库详情。
  const enterprises = session?.enterprises ?? new Map();
  function rowOf(repo, kind, row, reason) {
    const enterprise = enterpriseOf(row.base?.repo) || enterpriseOf(row.repository)
      || enterpriseOf(row) || enterprises.get(repo.toLowerCase()) || '';
    return projectRow(repo, kind, row, reason, enterprise);
  }
  const cached = session ? session.cached : (key, ttl, fn) => fn();
  const limited = session ? session.limit : fn => fn();

  async function request(path, params, signal = requestSignal) {
    if (!credential) throw new GiteeError('请先在 Gitee 工作台的设置里保存私人令牌。', 401);
    const url = new URL(`/api/v5${path}`, ORIGIN);
    url.search = new URLSearchParams(params);
    let response;
    signal?.throwIfAborted();
    try {
      for (const scheme of ['Bearer', 'token']) {
        response = await limited(() => fetchImpl(url, {
          headers: { accept: 'application/json', authorization: `${scheme} ${credential}` },
          redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)].filter(Boolean)),
        }), background, signal);
        if (response.status !== 401 || scheme === 'token') break;
        await response.body?.cancel();
      }
    } catch {
      throw new GiteeError('无法连接 Gitee，请检查网络后重试。');
    }
    if (!response.ok) {
      await response.body?.cancel();
      const messages = {
        401: 'Gitee 私人令牌无效或已过期。', 403: '当前令牌没有访问此资源的权限。',
        404: 'Gitee 资源不存在或当前账号无法访问。', 429: 'Gitee 请求受限，请稍后刷新。',
      };
      throw new GiteeError(messages[response.status] ?? `Gitee 请求失败（HTTP ${response.status}）。`,
        Object.hasOwn(messages, response.status) ? response.status : 502);
    }
    const data = await response.json().catch(() => { throw new GiteeError('Gitee 返回了无法解析的响应。'); });
    return { data, response };
  }

  async function get(path, params, signal) {
    return (await request(path, params, signal)).data;
  }

  /** 创建类写操作：表单编码，复用同一套鉴权、限流与错误翻译。 */
  async function post(path, body, signal, method = 'POST') {
    if (!credential) throw new GiteeError('请先在 Gitee 工作台的设置里保存私人令牌。', 401);
    const url = new URL(`/api/v5${path}`, ORIGIN);
    let response;
    try {
      response = await limited(() => fetchImpl(url, {
        method,
        headers: {
          accept: 'application/json',
          authorization: `token ${credential}`,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams(body).toString(),
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)].filter(Boolean)),
      }));
    } catch {
      throw new GiteeError('无法连接 Gitee，请检查网络后重试。');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = typeof data?.message === 'string' ? data.message : '';
      const messages = {
        401: 'Gitee 私人令牌无效或已过期。',
        403: '当前令牌或账号没有在这个仓库创建的权限。',
        404: '仓库或起点引用不存在。',
        409: '同名分支或标签已存在。',
        422: '名称无效，或同名分支/标签已存在。',
      };
      if (/\/(contents\/.*|pulls)$/.test(path)) {
        messages[409] = '提交冲突，请核对新分支的文件或已有 PR。';
        messages[422] = '提交参数无效、分支没有差异或已有 PR。';
      }
      const fallback = `Gitee 创建失败（HTTP ${response.status}）。`;
      throw new GiteeError(detail && response.status >= 500 ? fallback : (messages[response.status] ?? (detail || fallback)),
        Object.hasOwn(messages, response.status) ? response.status : 502);
    }
    return data ?? {};
  }

  async function page(path, params, signal, size = PAGE_SIZE) {
    return list(await get(path, { ...params, page: params.page ?? 1, per_page: size }, signal));
  }

  /** 分页列表：总数与总页数来自响应头 total_count / total_page（实测存在）。 */
  async function paged(path, params, signal) {
    const { data, response } = await request(path, { ...params, per_page: PAGE_SIZE }, signal);
    const rows = list(data);
    const total = Number(response.headers.get('total_count'));
    const pages = Number(response.headers.get('total_page'));
    return {
      rows,
      total: Number.isSafeInteger(total) && total >= 0 ? total : null,
      more: Number.isSafeInteger(pages) && pages > 0
        ? Number(params.page ?? 1) < pages
        : rows.length === PAGE_SIZE,
    };
  }

  // ---------------------------------------------------------- 账号与仓库目录
  async function account(signal) {
    if (!credential) throw new GiteeError('请先配置 Gitee 登录凭据。', 400);
    // 同一个令牌十分钟内不必反复问 /user：每次进面板都省一趟往返。
    return cached('account', 10 * 60_000, async () => {
      const user = await get('/user', {}, signal);
      if (!user?.login) throw new GiteeError('Gitee 账号响应缺少登录名。');
      return user.login;
    });
  }

  async function repositoriesPage(number, signal, size = 20) {
    if (!credential) throw new GiteeError('请先配置 Gitee 登录凭据。', 400);
    return cached(`repos:${size}:${number}`, 30 * 60_000, async () => {
      const rows = list(await get('/user/repos', {
        sort: 'updated', direction: 'desc', page: number, per_page: size,
      }, signal));
      for (const row of rows) {
        if (validRepo(row.full_name)) enterprises.set(row.full_name.toLowerCase(), enterpriseOf(row));
      }
      return { repositories: rows.map(row => row.full_name).filter(validRepo), more: rows.length === size };
    });
  }

  async function allRepositories(signal) {
    const names = new Set();
    for (let number = 1; ; number++) {
      const result = await repositoriesPage(number, signal, 100);
      for (const name of result.repositories) names.add(name);
      if (!result.more) return [...names];
    }
  }

  function select(repo) {
    const found = typeof repo === 'string' && repos.find(item => item.toLowerCase() === repo.toLowerCase());
    if (!found) throw new GiteeError('请从已配置的仓库中选择。', 400);
    return found;
  }

  /** 仓库上下文：默认分支、企业归属与权限，10 分钟缓存，驱动创建入口是否可用。 */
  // ---------------------------------------------------------- 仓库上下文 / 分支 / 标签 / 创建
  async function repositoryFor(repo, signal) {
    if (!validRepo(repo)) throw new GiteeError('仓库无效。', 400);
    return cached(`repo:${repo.toLowerCase()}`, 10 * 60_000, async () => {
      const data = await get(`/repos/${repo}`, {}, signal);
      const enterprise = enterpriseOf(data);
      enterprises.set(repo.toLowerCase(), enterprise);
      return {
        name: data?.full_name ?? repo,
        defaultBranch: data?.default_branch ?? '',
        enterprise,
        permission: {
          admin: data?.permission?.admin === true,
          push: data?.permission?.push === true,
          pull: data?.permission?.pull === true,
        },
        web: repoWeb(repo, enterprise),
      };
    });
  }

  return {
    repositories: repositoriesPage,
    allRepositories,
    /** 拿令牌打一次 /user，供页面保存前验证。 */
    whoami: account,
    repository: repositoryFor,
    async contents(repo, ref, path = '') {
      const parts = path ? path.split('/') : [];
      if (!validRepo(repo) || !ref || /[\x00-\x1f]/.test(ref + path)
          || parts.some(part => !part || part === '.' || part === '..')) {
        throw new GiteeError('无效的仓库、版本或路径。', 400);
      }
      const suffix = parts.map(part => '/' + encodeURIComponent(part)).join('');
      const data = await get(`/repos/${repo}/contents${suffix}`, { ref });
      if (Array.isArray(data)) {
        const entries = data.map(({ name, type, sha, size }) => ({
          name, type, sha, size, path: path ? path + '/' + name : name,
        }));
        entries.sort((a, b) => Number(b.type === 'dir') - Number(a.type === 'dir')
          || a.name.localeCompare(b.name, 'zh', { numeric: true }));
        return { entries };
      }
      if (data?.encoding !== 'base64' || typeof data.content !== 'string') {
        return { unavailable: '此文件无法在线预览。' };
      }
      const bytes = Buffer.from(data.content, 'base64');
      if (bytes.length > 1024 * 1024) return { unavailable: '文件超过 1 MB，请在 Gitee 查看。' };
      const image = /\.(png|jpe?g|gif|webp)$/i.exec(path);
      if (image) return { image: `data:image/${image[1].toLowerCase().replace(/^jpg$/, 'jpeg')};base64,${bytes.toString('base64')}` };
      try {
        if (!bytes.includes(0)) return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), sha: data.sha };
      } catch { /* 非 UTF-8 文件 */ }
      return { unavailable: '二进制或非 UTF-8 文件，请在 Gitee 查看。' };
    },
    async branches(repo, number, signal) {
      if (!validRepo(repo)) throw new GiteeError('仓库无效。', 400);
      const { rows, total, more } = await paged(`/repos/${repo}/branches`, { page: number }, signal);
      return {
        rows: rows.map(row => ({
          name: row.name ?? '',
          protected: row.protected === true,
          sha: (row.commit?.sha ?? '').slice(0, 8),
          committed: row.commit?.commit?.committer?.date ?? row.commit?.commit?.author?.date ?? '',
          message: (row.commit?.commit?.message ?? '').split('\n')[0],
        })).filter(row => row.name).sort(byCommitted),
        total, more, page: number, pageSize: PAGE_SIZE,
      };
    },
    async tags(repo, number, signal) {
      if (!validRepo(repo)) throw new GiteeError('仓库无效。', 400);
      const { rows, total, more } = await paged(`/repos/${repo}/tags`, { page: number }, signal);
      return {
        rows: rows.map(row => ({
          name: row.name ?? '',
          message: row.message ?? '',
          sha: (row.commit?.sha ?? '').slice(0, 8),
          committed: row.commit?.date ?? '',
        })).filter(row => row.name).sort(byCommitted),
        total, more, page: number, pageSize: PAGE_SIZE,
      };
    },
    // 每个任务只操作自己刚创建的分支。超时后先核对远端状态，再决定是否继续。
    async quickStep(job, signal) {
      const { repo, refs, name, path, content, message, title, body, base } = job.input;
      const root = `/repos/${repo}`;
      const branch = ref => get(root + '/branches/' + encodeURIComponent(ref), {}, signal);
      const file = root + '/contents/' + path.split('/').map(encodeURIComponent).join('/');
      async function optional(read) {
        try { return await read(); }
        catch (error) { if (error.status !== 404) throw error; return null; }
      }
      if (!job.created) {
        const { permission, web } = await repositoryFor(repo, signal);
        job.web = web;
        if (!permission.push && !permission.admin) throw new GiteeError('没有仓库推送权限。', 403);
        const start = await branch(refs);
        if (base !== refs) await branch(base);
        if (await optional(() => branch(name))) {
          throw new GiteeError('分支已存在，请核对创建结果或重新生成名称。', 409);
        }
        if (!start?.commit?.sha) throw new GiteeError('无法确认基准分支。');
        job.start = start.commit.sha;
        try {
          await post(root + '/branches', { refs, branch_name: name }, signal);
        } catch (error) {
          // 分支没有唯一的请求标记，不能只凭同名和相同起点认领。
          if (error.status !== 502) throw error;
          const remote = await optional(() => branch(name));
          if (remote) throw new GiteeError('创建响应中断，远端已有同名分支。请在 Gitee 核对，未继续提交。', 409);
          throw error;
        }
        job.created = true;
        return { step: 'file' };
      }
      if (!job.committed) {
        const tip = (await branch(name))?.commit?.sha;
        // Gitee 对不存在的文件也可能返回 HTTP 200 和空数组。
        const found = await optional(() => get(file, { ref: name }, signal));
        const current = Array.isArray(found) && !found.length ? null : found;
        const encoded = Buffer.from(content).toString('base64');
        if (job.attempted && tip && tip !== job.start && current?.content?.replace(/\s/g, '') === encoded) {
          // 内容一致并不能证明这是上次提交，核对父提交、作者、消息及变更范围。
          const commit = await get(root + '/commits/' + encodeURIComponent(tip), {}, signal);
          if (commit.sha !== tip || commit.parents?.length !== 1 || commit.parents[0].sha !== job.start ||
              commit.commit?.message?.trim() !== message.trim() || commit.author?.login !== await account(signal) ||
              commit.files?.length !== 1 || commit.files[0].filename !== path || commit.files[0].previous_filename) {
            throw new GiteeError('无法确认远端提交属于当前任务，请在 Gitee 核对。', 409);
          }
          job.committed = tip;
        } else {
          if (tip !== job.start) throw new GiteeError('新分支已发生变化，请先在 Gitee 核对。', 409);
          if (current && (!current.sha || current.type !== 'file')) throw new GiteeError('该路径无法更新。', 409);
          if (current && current.sha !== job.approvedSha) {
            job.pendingSha = current.sha;
            return { step: 'confirm', sha: current.sha };
          }
          job.attempted = true;
          const data = await post(file, {
            branch: name, message, content: encoded, ...(current ? { sha: current.sha } : {}),
          }, signal, current ? 'PUT' : 'POST');
          if (!data.commit?.sha) throw new GiteeError('提交结果未确认，请重试核对。');
          job.committed = data.commit.sha;
        }
        return { step: 'pull', commit: job.committed };
      }
      if (job.result) return job.result;
      if ((await branch(name))?.commit?.sha !== job.committed) throw new GiteeError('分支已变化，请手动核对提交。', 409);
      const pulls = root + '/pulls';
      const existing = list(await get(pulls, { state: job.pullAttempted ? 'all' : 'open', head: name, base }, signal))
        .find(pr => pr.head?.ref === name && pr.base?.ref === base &&
          pr.head.repo?.full_name === repo && pr.head.sha === job.committed);
      if (!existing && job.pullAttempted) {
        throw new GiteeError('上次创建 PR 的结果未确认，请在 Gitee 核对，已暂停重复提交。', 409);
      }
      let pr = existing;
      if (!pr) {
        job.pullAttempted = true;
        try {
          pr = await post(pulls, { title, head: name, base, body }, signal);
        } catch (error) {
          if (error.status < 500) job.pullAttempted = false;
          throw error;
        }
      }
      if (!NUMBER.test(String(pr.number))) throw new GiteeError('PR 结果未确认，请重试核对。');
      job.result = { step: 'done', number: pr.number, existing: Boolean(existing), url: `${job.web}/pulls/${pr.number}` };
      return job.result;
    },
    async createBranch(repo, refs, name, signal) {
      if (!validRepo(repo)) throw new GiteeError('仓库无效。', 400);
      const invalid = refNameError(name);
      if (invalid) throw new GiteeError(invalid, 400);
      const data = await post(`/repos/${repo}/branches`, { refs: refs || 'master', branch_name: name }, signal);
      return { name: data?.name ?? name };
    },
    async createTag(repo, refs, name, message, signal) {
      if (!validRepo(repo)) throw new GiteeError('仓库无效。', 400);
      const invalid = refNameError(name);
      if (invalid) throw new GiteeError(invalid, 400);
      const data = await post(`/repos/${repo}/tags`, {
        refs: refs || 'master', tag_name: name, tag_message: message ?? '',
      }, signal);
      return { name: data?.name ?? name };
    },
    // -------------------------------------------------------- PR / Issue 列表
    async pulls(repo, filter, state, number, signal, skip = 0) {
      if (!credential || !validRepo(repo)) throw new GiteeError('请先登录并选择有效仓库。', 400);
      if (!Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(skip) || skip < 0) {
        throw new GiteeError('分页参数无效。', 400);
      }
      const params = { state, page: number };
      const field = filter === 'testing' ? 'testers' : 'assignees';
      let needle = '';
      if (filter !== 'all') {
        const login = await account(signal);
        needle = login.toLowerCase();
        params[filter === 'created' ? 'author' : filter === 'testing' ? 'tester' : 'assignee'] = login;
      }
      const path = `/repos/${repo}/pulls`;
      const match = row => (filter === 'created'
        ? row?.user?.login?.toLowerCase() === needle
        : Array.isArray(row?.[field]) && row[field].some(person => person?.login?.toLowerCase() === needle));
      const verifiable = rows => rows.some(row => (filter === 'created'
        ? typeof row?.user?.login === 'string'
        : Array.isArray(row?.[field])));
      const output = rows => rows.map(row => rowOf(repo, 'pull', row)).filter(Boolean);

      if (filter === 'all') {
        const { rows, total, more } = await paged(path, params, signal);
        return {
          rows: output(rows), total, more, page: number,
          nextPage: more ? number + 1 : null, pageSize: PAGE_SIZE,
        };
      }

      // 部分仓库（尤其企业/私有部署）会忽略 tester/assignee 参数，返回未过滤列表。
      // 只要响应里带得出评审/测试人，就在宿主侧再卡一次；如果这一页全被滤掉，
      // 继续向后翻，直到找到条目或确认没有下一页，避免“空页但还有下一页”的假空状态。
      let cursor = number;
      let toSkip = skip;
      let more = false;
      let total = null;
      let filteredOut = false;
      let canFilter = null;
      let nextPage = null;
      let nextSkip = 0;
      let exhausted = false;
      let warnings = [];
      const collected = [];

      for (let fetched = 0; fetched < MAX_FILTER_PAGES; fetched += 1) {
        const result = await paged(path, { ...params, page: cursor }, signal);
        const rows = result.rows;
        if (canFilter === null && rows.length) canFilter = verifiable(rows);
        if (canFilter === false) {
          // 上游没给评审/测试人字段，无法在宿主侧复核，按原样返回这一页。
          return {
            rows: output(rows), total: result.total, more: result.more, page: cursor,
            nextPage: result.more ? cursor + 1 : null, pageSize: PAGE_SIZE,
          };
        }
        const matched = rows.filter(match);
        more = result.more;
        total = result.total;
        if (matched.length !== rows.length) filteredOut = true;

        if (toSkip >= matched.length) {
          toSkip -= matched.length;
        } else {
          const available = matched.slice(toSkip);
          const need = PAGE_SIZE - collected.length;
          if (available.length > need) {
            collected.push(...available.slice(0, need));
            nextPage = cursor;
            nextSkip = toSkip + need;
            break;
          }
          collected.push(...available);
          toSkip = 0;
        }

        if (collected.length >= PAGE_SIZE) break;
        if (!result.more) {
          exhausted = true;
          break;
        }
        cursor += 1;
      }

      if (exhausted) {
        nextPage = null;
        nextSkip = 0;
      } else if (!nextPage) {
        if (more) {
          nextPage = cursor + 1;
          nextSkip = 0;
        } else if (collected.length < PAGE_SIZE) {
          // 补页窗口用完但上游还有数据，提示而不是静默截断。
          warnings = ['筛选结果分散在较多页面，当前只扫描了前几页。'];
          nextPage = cursor + 1;
          nextSkip = 0;
        }
      }

      return {
        rows: output(collected),
        // 宿主侧真的滤掉行后，接口的总数就不再是这份结果的总数；原样全匹配时仍可信。
        total: filteredOut ? null : total,
        more: Boolean(nextPage),
        page: number,
        nextPage,
        nextSkip,
        pageSize: PAGE_SIZE,
        warnings,
      };
    },
    /** 多选仓库的 PR：每个仓库独立翻页，按创建时间归并；角色筛选仍逐仓库强制校验。 */
    async pullsAcross(names, filter, state, number, signal) {
      if (!credential) throw new GiteeError('请先配置 Gitee 登录凭据。', 400);
      const repos = names.filter(validRepo).slice(0, 10);
      if (!repos.length) throw new GiteeError('请先选择有效仓库。', 400);
      const login = filter === 'all' ? '' : (await account(signal)).toLowerCase();
      const field = filter === 'testing' ? 'testers' : 'assignees';
      const sources = repos.map(repo => ({ repo, page: 0, rows: [], more: true, total: 0, dropped: false }));
      const warnings = [];
      async function refill(source) {
        while (source.more && !source.rows.length) {
          signal?.throwIfAborted();
          try {
            const params = { state, page: source.page + 1 };
            if (filter !== 'all') params[filter === 'created' ? 'author' : filter === 'testing' ? 'tester' : 'assignee'] = login;
            const result = await paged(`/repos/${source.repo}/pulls`, params, signal);
            source.page += 1;
            source.more = result.more;
            source.total = result.total ?? (source.total + result.rows.length);
            const verifiable = filter !== 'all' && result.rows.some(row => (filter === 'created'
              ? typeof row?.user?.login === 'string'
              : Array.isArray(row?.[field])));
            const kept = verifiable
              ? result.rows.filter(row => (filter === 'created'
                ? row?.user?.login?.toLowerCase() === login
                : row[field].some(person => person?.login?.toLowerCase() === login)))
              : result.rows;
            if (kept.length !== result.rows.length) source.dropped = true;
            source.rows = kept.map(row => rowOf(source.repo, 'pull', row)).filter(Boolean).sort(byCreated);
          } catch (error) {
            source.more = false;
            warnings.push(`${source.repo}：${error.message}`);
          }
        }
      }
      await batches(sources, refill);
      const { rows, more } = await mergeRows(sources, number, PAGE_SIZE, row => `${row.repo}/${row.number}`, refill, signal);
      return {
        rows,
        total: sources.some(source => source.dropped) ? null : sources.reduce((sum, source) => sum + source.total, 0),
        more, page: number, pageSize: PAGE_SIZE, warnings,
      };
    },
    /** 多选仓库的分支 / 标签：带上所属仓库与各自的企业链接，按提交时间归并。 */
    async refsAcross(kind, names, number, signal) {
      if (!credential) throw new GiteeError('请先配置 Gitee 登录凭据。', 400);
      const repos = names.filter(validRepo).slice(0, 10);
      if (!repos.length) throw new GiteeError('请先选择有效仓库。', 400);
      const sources = await Promise.all(repos.map(async repo => {
        const info = await repositoryFor(repo, signal).catch(() => null);
        return { repo, web: info?.web ?? `${ORIGIN}/${repo}`, defaultBranch: info?.defaultBranch ?? '', page: 0, rows: [], more: true, total: 0 };
      }));
      const warnings = [];
      async function refill(source) {
        while (source.more && !source.rows.length) {
          signal?.throwIfAborted();
          try {
            const result = await paged(`/repos/${source.repo}/${kind}`, { page: source.page + 1 }, signal);
            source.page += 1;
            source.more = result.more;
            source.total = result.total ?? (source.total + result.rows.length);
            source.rows = result.rows.map(row => {
              const committed = kind === 'branches'
                ? row.commit?.commit?.committer?.date ?? row.commit?.commit?.author?.date ?? ''
                : row.commit?.date ?? '';
              return {
                repo: source.repo,
                web: source.web,
                isDefault: kind === 'branches' && row.name === source.defaultBranch,
                name: row.name ?? '',
                protected: row.protected === true,
                sha: (row.commit?.sha ?? '').slice(0, 8),
                committed,
                created: committed,
                message: kind === 'branches' ? (row.commit?.commit?.message ?? '').split('\n')[0] : row.message ?? '',
              };
            }).filter(row => row.name).sort(byCreated);
          } catch (error) {
            source.more = false;
            warnings.push(`${source.repo}：${error.message}`);
          }
        }
      }
      await batches(sources, refill);
      const { rows, more } = await mergeRows(sources, number, PAGE_SIZE, row => `${row.repo}/${row.name}`, refill, signal);
      return {
        rows, total: sources.reduce((sum, source) => sum + source.total, 0),
        more, page: number, pageSize: PAGE_SIZE, warnings,
      };
    },
    async issues(filter, state, number, signal = requestSignal) {
      if (!credential) throw new GiteeError('请先配置 Gitee 登录凭据。', 400);
      const params = { state, sort: 'created', direction: 'desc' };
      if (filter === 'created') {
        const { rows: data, total, more } = await paged('/user/issues', { ...params, filter, page: number }, signal);
        const rows = data.map(row => validRepo(row.repository?.full_name)
          ? rowOf(row.repository.full_name, 'issue', row) : null).filter(Boolean);
        return { rows: rows.sort(byCreated), total, more, page: number, pageSize: PAGE_SIZE, warnings: [] };
      }
      const login = filter === 'participated' ? (await account(signal)).toLowerCase() : null;
      const names = await allRepositories(signal);
      const sources = names.map(repo => ({ repo, page: 0, rows: [], more: true, total: 0 }));
      const warnings = [];
      async function refill(source) {
        while (source.more && !source.rows.length) {
          signal?.throwIfAborted();
          try {
            const result = await paged(`/repos/${source.repo}/issues`, { ...params, page: ++source.page }, signal);
            source.more = result.more;
            source.total = result.total ?? (source.total + result.rows.length);
            source.rows = result.rows.filter(row => !login || row.collaborators?.some(person => person.login?.toLowerCase() === login))
              .map(row => rowOf(source.repo, 'issue', row)).filter(Boolean).sort(byCreated);
          } catch (error) {
            source.more = false;
            warnings.push(`${source.repo}：${error.message}`);
          }
        }
      }
      await batches(sources, refill);
      const rows = [];
      const seen = new Set();
      const start = (number - 1) * PAGE_SIZE;
      while (rows.length <= PAGE_SIZE) {
        signal?.throwIfAborted();
        let next;
        for (const source of sources) {
          if (source.rows.length && (!next || byCreated(source.rows[0], next.rows[0]) < 0)) next = source;
        }
        if (!next) break;
        const row = next.rows.shift();
        const key = row.number;
        if (!seen.has(key)) {
          if (seen.size >= start) rows.push(row);
          seen.add(key);
        }
        if (rows.length <= PAGE_SIZE) await refill(next);
      }
      return {
        rows: rows.slice(0, PAGE_SIZE),
        // 「我参与的」要按协作者逐行过滤，接口给不出过滤后的总数，只能如实说明。
        total: login ? null : sources.reduce((sum, source) => sum + source.total, 0),
        more: rows.length > PAGE_SIZE, page: number, pageSize: PAGE_SIZE, warnings,
      };
    },
    // 消息按账号分页，不参与所选仓库的待办查询。
    async messages(number = 1, signal = requestSignal) {
      if (!credential) return { configured: false };
      const now = Date.now();
      const cutoff = now - 30 * 24 * 60 * 60 * 1000;
      const data = await get('/notifications/threads', {
        unread: true, since: new Date(cutoff).toISOString(), page: number, per_page: INBOX_PAGE_SIZE,
      }, signal);
      const raw = list(data?.list);
      // 接口可能返回近期更新的老消息，按列表显示的时间再次校验。
      const recent = raw.filter(thread => {
        const time = Date.parse(thread?.created_at || thread?.updated_at);
        return time >= cutoff && time <= now;
      });
      const rows = recent.map(thread => notificationOf(thread, enterprises)).filter(Boolean).sort(byCreated);
      return { configured: true, rows, page: number, pageSize: INBOX_PAGE_SIZE, more: recent.length === INBOX_PAGE_SIZE };
    },

    async inbox(repo, number = 1, group = 'review', signal = requestSignal) {
      const names = Array.isArray(repo) ? repo : [repo];
      if (!names.length || !names.every(validRepo)) throw new GiteeError('请选择有效仓库。', 400);
      if (!['review', 'testing', 'created'].includes(group)) throw new GiteeError('待办分组无效。', 400);
      const repositories = [...new Set(names)];
      const warnings = [];
      const result = { repositories, configured: Boolean(credential), page: number, pageSize: INBOX_PAGE_SIZE, warnings };
      if (!credential) return { ...result, rows: [], more: false };
      const login = await account(signal);
      const issues = group === 'created';
      const kind = issues ? 'issue' : 'pull';
      const reason = { review: '待我评审', testing: '待我测试', created: '我创建的 Issue' }[group];
      const filter = issues ? { creator: login } : group === 'testing' ? { tester: login } : { assignee: login };
      // 仅在当前分组内归并仓库和状态，同一 PR 可在评审和测试两组分别出现。
      const sources = repositories.flatMap(repo => (issues ? ['open', 'progressing'] : ['open'])
        .map(state => ({ repo, state, page: 0, rows: [], more: true })));
      async function refill(source) {
        while (source.more && !source.rows.length) {
          signal?.throwIfAborted();
          try {
            const path = `/repos/${source.repo}/${issues ? 'issues' : 'pulls'}`;
            const raw = await page(path, { ...filter, state: source.state, sort: 'created', direction: 'desc',
              page: ++source.page }, signal, INBOX_PAGE_SIZE);
            source.more = raw.length === INBOX_PAGE_SIZE;
            source.rows = raw.map(row => rowOf(source.repo, kind, row, reason)).filter(Boolean).sort(byCreated);
          } catch (error) {
            source.more = false;
            warnings.push(`${source.repo} · ${reason}：${error.message}`);
          }
        }
      }
      await batches(sources, refill);
      const merged = await mergeRows(sources, number, INBOX_PAGE_SIZE, row => row.repo + '/' + row.number, refill, signal);
      return { ...result, account: login, ...merged };
    },
    async issue(repo, number, signal) {
      if (!credential || !validRepo(repo) || !/^[a-z0-9]+$/i.test(number)) throw new GiteeError('请选择有效 Issue。', 400);
      const row = await get(`/repos/${repo}/issues/${number}`, {}, signal);
      if (String(row?.number) !== number || (row.repository?.full_name && row.repository.full_name.toLowerCase() !== repo.toLowerCase())) {
        throw new GiteeError('Gitee 返回的 Issue 与请求不一致。');
      }
      return { kind: 'issue', repo, number, title: String(row.title ?? ''), body: String(row.body ?? '').trim() };
    },
    // 仅用户确认生成后读取差异，兼容 V5 字符串和对象两种 patch。
    async pullFiles(repo, number, signal) {
      if (!validRepo(repo) || !NUMBER.test(number)) throw new GiteeError('PR 无效。', 400);
      const files = [];
      for (let n = 1; n <= 10; n++) {
        const batch = await page(`/repos/${repo}/pulls/${number}/files`, { page: n }, signal, 100);
        for (const f of batch) files.push({
          filename: String(f.filename ?? ''), status: f.status ?? '',
          additions: Number(f.additions) || 0, deletions: Number(f.deletions) || 0,
          patch: typeof f.patch === 'string' ? f.patch : f.patch?.diff || '',
        });
        if (batch.length < 100) break;
      }
      return files;
    },
    async pull(repo, number, signal, browse = false) {
      if (browse && !validRepo(repo)) throw new GiteeError('仓库无效。', 400);
      const name = browse ? repo : select(repo);
      if (!NUMBER.test(number)) throw new GiteeError('PR 编号无效。', 400);
      if (!credential) throw new GiteeError('请配置 Gitee 私人令牌。', 400);
      const path = `/repos/${name}/pulls/${number}`;
      const pr = await get(path, {}, signal);
      const summary = rowOf(name, 'pull', pr, '');
      if (!summary || summary.number !== number) throw new GiteeError('Gitee 返回的 PR 编号与请求不一致。');
      // 详情只保留描述：变更文件与讨论都交给 Gitee 网页，省掉两次额外请求。
      return {
        ...summary, state: pr.state, author: pr.user?.login, body: pr.body,
        head: pr.head?.ref, base: pr.base?.ref, sha: pr.head?.sha,
      };
    },
  };
}
