// GitHub owns durable state. The calling skill owns approvals and interpretation.
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';

export const githubHelp = `github create OWNER/REPO [--apply]              JSON {title,body,parent?}
github attach OWNER/REPO ISSUE CHILD [--apply]  verify native sub-issue
github resume OWNER/REPO ISSUE                  optional JSON {prs:[...]}
github list OWNER/REPO ISSUE
github get OWNER/REPO ISSUE ARTIFACT
github publish OWNER/REPO ISSUE [--apply]       JSON {name,type,body,pr?}
  type: plan, generic (CR), embedded_html or link. For CRs use "CR - outcome".
  Supply pr to prefer the delivering PR and cross-link the receipt.
  To edit, include number and expected (the previous get result). Set host
  to the existing issue or PR number for an edit with pr. Writes default to
  offline previews. Use --apply only for authorized GitHub changes.`;

function check(condition, message) {
  if (!condition) throw new Error(message);
}
function id(value) {
  check(/^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)), 'Expected a positive GitHub number');
  return Number(value);
}
function content(value) {
  check(typeof value === 'string' && value.trim(), 'Expected nonempty text');
  return value;
}

// Send text on stdin. GitHub Markdown must never be executed or echoed as an argv error.
async function request(path, method = 'GET', data) {
  const args = ['api', '--hostname', 'github.com', '-X', method, '-H', 'X-GitHub-Api-Version: 2026-03-10', path];
  if (data) args.push('--input', '-');
  const pending = promisify(execFile)('gh', args, {
    timeout: 60000, maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GH_PROMPT_DISABLED: '1' },
  });
  const stdin = pending.child.stdin;
  stdin?.on('error', () => {}); // gh may exit before reading input, e.g. no authentication.
  stdin?.end(data ? JSON.stringify(data) : '');
  try {
    const { stdout } = await pending;
    return JSON.parse(stdout);
  } catch (e) {
    const detail = e.code === 'ENOENT' ? 'Install GitHub CLI (gh)' : e.stderr?.trim() || 'No valid response';
    const error = new Error(`${method} ${path}: ${detail}`);
    error.status = Number(detail.match(/HTTP (\d{3})/)?.[1]);
    throw error;
  }
}

function checkout() {
  const git = (...args) => {
    const result = spawnSync('git', args, { encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trimEnd() : null;
  };
  return { head: git('rev-parse', 'HEAD'), status: git('status', '--porcelain') };
}

export async function githubCommand(args, input = {}, api = request) {
  const apply = args.includes('--apply');
  const [op, repo, target, number, ...extra] = args.filter(a => a !== '--apply');
  check(/^[a-z\d][a-z\d-]*\/[a-z\d_.-]+$/i.test(repo) && !/\/\.{1,2}$/.test(repo), githubHelp);
  check(!extra.length && ['list','get','attach','publish','resume','create'].includes(op), githubHelp);
  check((op !== 'create' || !target) && (['get','attach'].includes(op) || !number), githubHelp);
  const issue = op === 'create' ? null : id(target);
  const base = `repos/${repo}`;
  const web = `https://github.com/${repo}`;
  const path = n => `${base}/issues/${id(n)}`;
  const artifacts = n => path(n) + '/artifacts';

  async function pages(endpoint, key) {
    const result = [];
    for (let page = 1; ; page++) {
      const response = await api(`${endpoint}${endpoint.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      const batch = key ? response[key] : response;
      check(Array.isArray(batch), 'Unexpected GitHub list response');
      result.push(...batch);
      if (batch.length < 100) return result;
    }
  }

  async function readIssue(n) {
    const item = await api(path(n));
    const kind = item.pull_request ? 'pull' : 'issues';
    check(item.number === n && item.html_url.toLowerCase() === `${web}/${kind}/${n}`.toLowerCase(),
      'Repository or issue identity changed');
    return item;
  }

  async function readArtifact(n, num) {
    const result = await api(artifacts(n) + '/' + id(num));
    const a = result.artifact ?? result;
    check(a.number === id(num) && typeof a.body === 'string' &&
      ['pull', 'issues'].some(kind => a.html_url?.toLowerCase() === `${web}/${kind}/${n}/artifacts/${num}`.toLowerCase()),
    'Unexpected artifact identity or missing content');
    return a;
  }

  // Never replay a mutation on ambiguous failure. Only authoritative readback
  // can turn a lost response into success.
  async function mutate(endpoint, method, data, verify) {
    try {
      await api(endpoint, method, data);
    } catch (error) {
      if (error.status >= 400 && error.status < 500) throw error;
      try { return await verify(); } catch (failure) {
        throw new Error(`Publication uncertain. Inspect GitHub before retrying. ${error.message}. ${failure.message}`);
      }
    }
    try { return await verify(); } catch (e) {
      throw new Error(`Write acknowledged but unverified. Inspect GitHub before retrying. ${e.message}`);
    }
  }

  async function attach(parent, child) {
    check(parent !== child, 'Cannot attach an issue to itself');
    const [p, c] = await Promise.all([readIssue(parent), readIssue(child)]);
    check(!p.pull_request && !c.pull_request, 'Native hierarchy requires issues');
    const linked = async () => (await pages(path(parent) + '/sub_issues')).some(a => a.id === c.id);
    const verify = async () => {
      check(await linked() && (await api(path(child) + '/parent')).id === p.id, 'Sub-issue readback failed');
      return { parent, child, published: true };
    };
    if (await linked()) return verify();
    return mutate(path(parent) + '/sub_issues', 'POST', { sub_issue_id: id(c.id), replace_parent: false }, verify);
  }

  if (op === 'attach') {
    const child = id(number);
    if (!apply) return { published: false, repo, parent: issue, child };
    return attach(issue, child);
  }

  if (op === 'create') {
    const title = content(input.title), body = content(input.body);
    const parent = input.parent == null ? null : id(input.parent);
    if (!apply) return { published: false, repo, title, body, parent };
    const identity = await api(base);
    check(identity.full_name.toLowerCase() === repo.toLowerCase(), 'Repository changed');
    if (parent) check(!(await readIssue(parent)).pull_request, 'Invalid parent');
    // Avoid search indexing latency after an interrupted create.
    const find = async () => {
      const matches = (await pages(base + '/issues?state=all')).filter(i => i.title === title);
      check(matches.length <= 1 && (!matches.length || (!matches[0].pull_request && matches[0].body === body)),
        'Conflicting issue or PR. Reuse an explicit number.');
      return matches[0];
    };
    const item = await find() ?? await mutate(base + '/issues', 'POST', { title, body }, find);
    check(item, 'Issue creation unverified');
    const saved = await readIssue(item.number);
    check(saved.title === title && saved.body === body, 'Issue changed during publication');
    if (parent) await attach(parent, saved.number);
    return { published: true, issue: saved };
  }

  if (op === 'list') return pages(artifacts(issue));
  if (op === 'get') return readArtifact(issue, number);

  if (op === 'resume') {
    const gaps = [];
    async function optional(label, read) {
      try { return await read(); }
      catch (e) { gaps.push(label + ': ' + e.message); return null; }
    }
    const load = async n => {
      const list = await pages(artifacts(n));
      const items = [];
      for (const a of list) items.push(await readArtifact(n, a.number));
      return items;
    };
    const item = await readIssue(issue);
    if (input.scope === 'plan') return {issue:item, children:await pages(path(issue) + '/sub_issues'), artifacts:await load(issue)};
    const timeline = await optional('timeline', () => pages(path(issue) + '/timeline'));
    const prs = new Set((input?.prs ?? []).map(id));
    if (item.pull_request) prs.add(issue);
    for (const event of timeline ?? []) {
      const ref = event.source?.issue;
      if (ref?.pull_request && ref.html_url?.toLowerCase() === `${web}/pull/${ref.number}`.toLowerCase()) prs.add(id(ref.number));
    }
    const pulls = [];
    for (const n of prs) {
      const pr = await optional('PR #' + n, () => api(base + '/pulls/' + n));
      if (!pr) continue;
      const sha = pr.head.sha;
      check(/^[a-f0-9]{40,64}$/.test(sha), 'Invalid PR head');
      const commit = base + '/commits/' + sha;
      pulls.push({ number: n, head: sha, state: pr.state, body: pr.body, merged: pr.merged,
        reviews: await optional('reviews #' + n, () => pages(base + '/pulls/' + n + '/reviews')),
        checks: await optional('checks #' + n, () => pages(commit + '/check-runs', 'check_runs')),
        statuses: await optional('statuses #' + n, () => pages(commit + '/statuses')),
        artifacts: await optional('PR artifacts #' + n, () => load(n)) });
    }
    const saved = await optional('artifacts', () => load(issue));
    if (saved && !item.pull_request && !saved.some(a => a.type === 'plan')) gaps.push('No plan on this issue. Check linked plans before creating one.');
    return { issue: item, comments: await optional('comments', () => pages(path(issue) + '/comments')),
      children: await optional('sub-issues', () => pages(path(issue) + '/sub_issues')),
      artifacts: saved, pulls, git: checkout(), gaps };
  }

  const { type, expected } = input;
  check(['plan','generic','embedded_html','link'].includes(type), 'Invalid artifact type');
  // GitHub rejects em dashes, punctuation and trailing separators.
  const name = content(input.name).replace(/[^a-z0-9._ -]+/gi, '-').replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '');
  const desired = { type, name: content(name), body: content(input.body) };
  const pr = input.pr == null ? null : id(input.pr);
  const edit = input.number == null ? null : id(input.number);
  const preferred = pr ?? issue;
  const host = input.host == null ? preferred : id(input.host);
  check(!pr || (pr !== issue && type === 'generic'), 'Use a distinct PR only for receipts');
  check(host === preferred || (edit && host === issue), 'Invalid artifact host');
  const same = (a, b) => a && b && a.type === b.type && a.name === b.name && a.body === b.body;
  if (edit) check(expected?.type === type && (!expected.number || expected.number === edit),
    'Supply expected from github get before editing');
  else check(!expected, 'Supply number to revise an existing artifact');
  if (!apply) return { published: false, repo, issue, host, number: edit, artifact: desired };

  const origin = await readIssue(issue);
  if (pr) check(!origin.pull_request && (await readIssue(pr)).pull_request, 'Expected issue and delivering PR');
  if (pr && input.candidate) {
    const current = await api(base + '/pulls/' + pr)
    check(current.head?.sha === input.candidate || (current.merged && current.merge_commit_sha === input.candidate),
      'PR candidate differs from the verified commit')
  }
  const find = async n => {
    const matches = (await pages(artifacts(n))).filter(a =>
      (type === 'plan' && a.type === 'plan') || a.name === name);
    check(matches.length <= 1, 'Ambiguous artifact names. Select a number.');
    return matches.length ? readArtifact(n, matches[0].number) : null;
  };
  async function save(n) {
    const verify = async () => {
      const current = edit ? await readArtifact(n, edit) : await find(n);
      check(same(current, desired), 'Artifact readback differs from requested change');
      return current;
    };
    if (edit) {
      const current = await readArtifact(n, edit);
      if (same(current, desired)) return current;
      check(same(current, expected) && (!expected.html_url || expected.html_url === current.html_url),
        'Artifact changed. Reconcile concurrent edits before updating.');
      const patch = {};
      for (const key of ['name','body']) if (desired[key] !== current[key]) patch[key] = desired[key];
      return mutate(artifacts(n) + '/' + edit, 'PATCH', patch, verify);
    }
    const existing = await find(n);
    if (existing) {
      check(same(existing, desired), 'Existing artifact differs. Use number and expected to revise.');
      return existing;
    }
    if (type === 'plan') check(!origin.body?.includes(web + '/issues/' + n + '/artifacts/'),
      'Referenced plan missing. Reconcile before creating another.');
    try { return await mutate(artifacts(n), 'POST', desired, verify); }
    catch (error) {
      // Only a definitive rejection of creation allows a fallback.
      if ([403,404,405,422].includes(error.status)) error.rejectedCreate = true;
      throw error;
    }
  }
  let destination = host;
  let artifact;
  // Look for a prior fallback receipt before attempting a new PR publication.
  if (pr && !edit && await find(issue)) destination = issue;
  try {
    artifact = await save(destination);
  } catch (e) {
    if (!pr || edit || destination !== pr || !e.rejectedCreate) throw e;
    destination = issue;
    artifact = await save(issue);
  }
  if (pr) {
    const endpoint = path(destination === pr ? issue : pr) + '/comments';
    const body = 'Change receipt: ' + artifact.html_url;
    const linked = async () => (await pages(endpoint)).some(c => c.body === body);
    try {
      if (!(await linked())) await mutate(endpoint, 'POST', { body }, async () => {
        check(await linked(), 'Comment readback failed');
      });
    } catch (e) {
      throw new Error(`Receipt saved at ${artifact.html_url}. Cross-link incomplete: ${e.message}`);
    }
  }
  return { published: true, host: destination, artifact };
}
