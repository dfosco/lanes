import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// The index lives for a single command. Scan current file contents including
// untracked source so deletes, renames and uncommitted edits cannot leave stale hits.

export const contextHelp = [
  'lanes context query|map|source [question, path or symbol] [--diff BASE] [--limit N]',
  'lanes context html [question] --repo OWNER/REPO [--diff BASE] [--limit N]',
  'lanes context drift [BASE] [--limit N]   optional JSON {receipts: [{html_url,body}]}',
].join('\n');

const supported = /\.(?:[mc]?[jt]sx?|py|go|rs)$/;
const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const list = (output) => output.split('\0').filter(Boolean);
const words = (s) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
const declaration =
  /^(?:(?:export|default|declare|async|pub|unsafe|abstract)\s+)*(?:function\*?|class|interface|enum|type|const|let|var|fn|struct|trait|def|func(?:\s*\([^)]*\))?)\s+([\w$]+)/;
const dependency =
  /(?:^(?:import|export)\s+(?:.*?from\s*)?|\b(?:require|import)\s*\(\s*)['"]([^'"]+)['"]/g;

function inspect(file, lines) {
  const edges = [];
  const nodes = [];
  let doc = [],
    inComment = false;
  for (const [i, raw] of lines.entries()) {
    const s = raw.trim();
    if (inComment || /^(\/\*|\/\/|#)/.test(s)) {
      inComment = (inComment || s.startsWith('/*')) && !s.includes('*/');
      doc.push(s.replace(/^(\/\*+|\*\/|\*|\/\/+!?|#)\s*|\s*\*\/$/g, ''));
      continue;
    }
    const match = raw.match(declaration);
    if (!nodes.length && doc.length && (!match || doc.some((d) => /^@module\b/.test(d)))) {
      nodes.push({ symbol: path.basename(file), line: 1, claim: doc.join('\n').trim() });
    }
    if (match) {
      const pyDoc = file.endsWith('.py') && lines[i + 1]?.trim().match(/^(?:"""|''')(.+?)(?:"""|'''|$)/);
      if (pyDoc) doc.push(pyDoc[1]);
      nodes.push({
        symbol: match[1],
        line: i + 1,
        signature: s.split(/\s+\{|\s*=>/)[0].slice(0, 200),
        claim: doc.join('\n').trim(),
      });
    }
    doc = [];
    for (const [, spec] of s.matchAll(dependency)) edges.push({ line: i + 1, spec });
    if (/\b(?:import|require)\s*\((?!\s*['"])/.test(s))
      edges.push({ line: i + 1, unresolved: 'dynamic expression' });
    const native = file.endsWith('.py')
      ? /^(?:import|from)\s+([.\w]+)/
      : /^(?:use|import)\s+"?([\w:/.-]+)/;
    if (/\.(py|rs|go)$/.test(file) && !s.includes('"') && s.match(native))
      edges.push({ line: i + 1, spec: s.match(native)[1] });
  }
  if (!nodes.length) nodes.push({ symbol: path.basename(file), line: 1, claim: doc.join('\n') });
  return { nodes, edges };
}

const extensions = ['', '.js', '.ts', '.tsx', '.jsx', '/index.js', '/index.ts'];

function readIndex(root, keepSource) {
  const entries = new Map(),
    skipped = [];
  const files = list(git(root, 'ls-files', '-co', '--exclude-standard', '-z'));
  for (const file of files.sort()) {
    const lesson = /^\.agents\/knowledge\/.+\.md$/.test(file);
    if (!lesson && !supported.test(file)) continue;
    if (/(^|\/)(node_modules|dist|build|vendor|\.lanes|\.clips)\/|\.min\.js$/.test(file)) continue;
    const full = path.join(root, file);
    if (!fs.existsSync(full)) continue;
    const stat = fs.lstatSync(full);
    if (!stat.isFile() || stat.size > 1048576 || fs.realpathSync(full) !== full) {
      skipped.push(file);
      continue;
    }
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    const item = lesson
      ? {
          nodes: [{ symbol: path.basename(file, '.md'), line: 1, claim: lines.join('\n') }],
          edges: [],
        }
      : inspect(file, lines);
    entries.set(file, { ...item, lines: keepSource ? lines : undefined, lesson, inbound: [] });
  }
  for (const [file, item] of entries) {
    for (const edge of item.edges) {
      if (!edge.spec) continue;
      const base = path.posix.join(path.posix.dirname(file), edge.spec);
      const target =
        edge.spec.startsWith('.') &&
        extensions
          .map((ext) => base + ext)
          .find((candidate) => entries.has(candidate));
      if (target) {
        edge.target = target;
        entries.get(target).inbound.push({ file, line: edge.line });
      } else edge.unresolved = 'external or unknown';
    }
  }
  return { entries, skipped };
}

function changes(root, base) {
  const sha = git(root, 'rev-parse', '--verify', '--end-of-options', base + '^{commit}').trim();
  const changed = new Map();
  for (const row of list(
    git(root, 'diff', '--no-ext-diff', '--no-renames', '--numstat', '-z', sha, '--'),
  )) {
    const [added, removed, ...rest] = row.split('\t');
    changed.set(rest.join('\t'), { added, removed });
  }
  for (const file of list(git(root, 'ls-files', '--others', '--exclude-standard', '-z')))
    changed.set(file, { untracked: true });
  return changed;
}

function html(repo, sha, results) {
  if (!/^[\w-]+\/[\w.-]+$/.test(repo || '') || ['.', '..'].includes(repo.split('/')[1]))
    throw Error('Specify --repo OWNER/REPO');
  const escape = (x) => x.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const rows = results.map(({ file, line, symbol, claim, imports }) => {
    const url =
      'https://github.com/' +
      repo +
      '/blob/' +
      sha +
      '/' +
      file.split('/').map(encodeURIComponent).join('/') +
      '#L' +
      line;
    return (
      '<details><summary>' +
      escape(symbol) +
      '</summary><a href="' +
      url +
      '">' +
      escape(file) +
      ':' +
      line +
      '</a><pre>' +
      escape(
        [
          claim,
          ...imports.map((e) => '→ ' + (e.target || e.spec || '') + ' ' + (e.unresolved || '')),
        ].join('\n'),
      ) +
      '</pre></details>'
    );
  });
  return {
    type: 'embedded_html',
    name: 'Architecture map',
    body: '<!doctype html><meta charset="utf-8"><h1>Architecture map</h1>' + rows.join(''),
  };
}

export async function contextCommand(args, input = {}) {
  const [mode, ...rest] = args;
  if (!mode || mode === '--help') return contextHelp;
  if (!['query', 'map', 'source', 'html', 'drift'].includes(mode)) throw Error(contextHelp);
  const flags = {},
    terms = [];
  for (let i = 0; i < rest.length; i++) {
    if (['--limit', '--diff', '--repo'].includes(rest[i])) {
      if (!rest[i + 1]) throw Error(contextHelp);
      flags[rest[i]] = rest[++i];
    } else terms.push(rest[i]);
  }
  const limit = Number(flags['--limit'] ?? 8);
  if (!Number.isInteger(limit) || limit < 1 || limit > 30) throw Error('Limit must be 1–30');
  const root = fs.realpathSync(git(process.cwd(), 'rev-parse', '--show-toplevel').trim());
  const base = flags['--diff'] ?? (mode === 'drift' ? (terms.shift() ?? 'HEAD') : undefined);
  const diff = base && changes(root, base);
  const { entries, skipped } = readIndex(root, mode === 'source');
  const receipts = input?.receipts ?? [];
  if (
    !Array.isArray(receipts) ||
    receipts.some((r) => typeof r?.body !== 'string' || typeof r.html_url !== 'string')
  ) {
    throw Error('Expected receipts with html_url and body');
  }
  const q = terms.join(' ').toLowerCase();
  const tokens = [...new Set(words(terms.join(' ')))].filter(
    (x) => !['the', 'is', 'how', 'does', 'a', 'what', 'and', 'where', 'to'].includes(x),
  );
  const ranked = [];
  for (const [file, item] of entries) {
    for (const node of item.nodes) {
      const { symbol, claim } = node;
      const affected =
        diff &&
        (diff.has(file) ||
          item.edges.some(
            (e) =>
              diff.has(e.target) ||
              (e.spec?.startsWith('.') && extensions.some(ext => diff.has(path.posix.join(path.posix.dirname(file), e.spec) + ext))),
          ) ||
          (item.lesson && [...diff.keys()].some((p) => claim.includes(p))) ||
          receipts.some((r) => claim.includes(r.html_url) || r.body.includes(file)));
      if (diff && !affected) continue;
      const name = new Set(words(symbol)),
        context = new Set(words(file + ' ' + claim));
      const score =
        (q && [symbol, file].some((x) => x.toLowerCase() === q) ? 100 : 0) +
        tokens.reduce((sum, t) => sum + (name.has(t) ? 4 : context.has(t) ? 1 : 0), 0);
      if (tokens.length && score === 0) continue;
      ranked.push({ file, item, node, score: score + (mode === 'drift' && claim ? 1 : 0) });
    }
  }
  ranked.sort((a, b) => b.score - a.score);
  const results = ranked.slice(0, limit).map(({ file, item, node }) => {
    const { symbol, line, claim } = node;
    const hit = {
      file,
      line,
      symbol,
      kind: item.lesson ? 'opinion' : 'source',
      description: claim.slice(0, 140),
    };
    if (mode === 'query') return hit;
    Object.assign(hit, {
      signature: node.signature,
      claim: claim.slice(0, 1000),
      imports: item.edges.slice(0, 12),
      importedBy: item.inbound.slice(0, 12),
    });
    if (mode === 'drift') {
      hit.reviewReceipts = receipts
        .filter((r) => claim.includes(r.html_url) || r.body.includes(file))
        .slice(0, 6)
        .map((r) => r.html_url);
    }
    if (mode === 'source') {
      hit.source = item.lines
        .slice(line - 1, line + 14)
        .join('\n')
        .slice(0, 2000);
      hit.tests = item.inbound.filter((x) => /(?:^|[/.])(?:tests?|spec)\b/.test(x.file)).slice(0, 8);
      hit.history = claim.match(/https:\/\/github\.com\/[^\s)]+/g)?.slice(0, 6) ?? [];
    }
    return hit;
  });
  if (mode === 'html') {
    if (git(root, 'status', '--porcelain'))
      throw Error('Commit or exclude pending edits before generating pinned HTML');
    return html(flags['--repo'], git(root, 'rev-parse', 'HEAD').trim(), results);
  }
  const report = {
    note: 'Lexical candidates. Check source before relying on authored claims or inferring runtime behavior.',
    matches: ranked.length,
    results,
    skipped: skipped.slice(0, limit),
    ...(diff && { base, changed: [...diff].slice(0, limit), changedTotal: diff.size }),
  };

  Object.defineProperty(report, 'markdown', { get: () => render(report) });
  return report;
}

function render(report) {
  const lines = [
    report.note,
    '',
    'Showing ' + report.results.length + ' of ' + report.matches + ' candidates',
  ];
  for (const hit of report.results) {
    lines.push('', '### ' + hit.symbol + ' · ' + hit.file + ':' + hit.line + ' (' + hit.kind + ')');
    if (hit.signature) lines.push(hit.signature);
    if (hit.claim || hit.description) lines.push(hit.claim || hit.description);
    for (const edge of hit.imports ?? [])
      lines.push(
        '- Import at line ' +
          edge.line +
          ' → ' +
          (edge.target ?? edge.spec ?? '') +
          (edge.unresolved ? ' (' + edge.unresolved + ')' : ''),
      );
    for (const ref of hit.importedBy ?? []) lines.push('- Imported by ' + ref.file + ':' + ref.line);
    if (hit.source) lines.push('```', hit.source, '```');
    for (const link of hit.reviewReceipts ?? []) lines.push('- Check receipt ' + link);
  }
  if (report.changed) {
    lines.push('', 'Changes since ' + report.base + ' (' + report.changedTotal + ' paths)');
    for (const [name, stat] of report.changed)
      lines.push(
        '- ' + name + ' ' + (stat.untracked ? 'untracked' : '+' + stat.added + ' -' + stat.removed),
      );
  }
  for (const name of report.skipped) lines.push('- Skipped ' + name);
  return lines.join('\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
}
