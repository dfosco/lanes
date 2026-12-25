import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { contextCommand } from './context.js';

const cr = 'https://github.com/acme/app/issues/5/artifacts/1';
function fixture(t) {
  const prior = process.cwd();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'context-'));
  t.after(() => {
    process.chdir(prior);
    fs.rmSync(root, { recursive: true, force: true });
  });
  process.chdir(root);
  const git = (...args) => execFileSync('git', args);
  const write = (file, body) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  };
  git('init', '-q');
  write(
    'ui/api.ts',
    [
      "import { load } from '../lib/store'",
      '/** Read notebook sessions.',
      ' * @boundary <script>test</script>',
      ' * @invariant Preserve open documents.',
      ' * @history ' + cr,
      ' */',
      'export function readSession() { return load() }',
      'const plug = import(runtime)',
    ].join('\n'),
  );
  write('ui/api.test.ts', "import { readSession } from './api'");
  write('lib/store.ts', 'export function load() {}');
  write('helper.py', 'def load(data):\n    """Read snapshot data."""\n    pass');
  write('.agents/knowledge/edit.md', '# Preference\nAsk before editing lib/store.ts. Evidence ' + cr);
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'sample');
  return write;
}

test('discovery separates ambiguity, authored claims and unresolved relationships', async (t) => {
  fixture(t);
  const a = await contextCommand(['query', 'How are notebook sessions read?']);
  assert.equal(a.results[0].symbol, 'readSession');
  assert.equal(a.results[0].source, undefined);
  const b = await contextCommand(['query', 'snapshot data']);
  assert.equal(b.results[0].file, 'helper.py');
  assert.equal((await contextCommand(['query', 'load'])).matches, 2);
  const hit = (await contextCommand(['source', 'readSession', '--limit', '1'])).results[0];
  assert.equal(hit.line, 7);
  assert.match(hit.claim, /@invariant/);
  assert.equal(hit.imports[0].target, 'lib/store.ts');
  assert.equal(hit.imports[1].unresolved, 'dynamic expression');
  assert.equal(hit.tests[0].file, 'ui/api.test.ts');
  assert.deepEqual(hit.history, [cr]);
  assert.match(hit.source, /^export function/);
  assert.equal((await contextCommand(['map', 'lib/store.ts'])).results[0].claim, '');
  await assert.rejects(contextCommand(['query', '--limit', '999']));
});

test('read-only drift follows renames, untracked source, deletion and contrary receipt evidence', async (t) => {
  const write = fixture(t);
  assert.equal((await contextCommand(['drift'])).matches, 0);
  const lesson = fs.readFileSync('.agents/knowledge/edit.md', 'utf8');
  const input = { receipts: [{ html_url: cr, body: 'The UI discards open documents. See ui/api.ts' }] };
  const review = await contextCommand(['drift'], input);
  assert.ok(review.results.some((x) => x.kind === 'opinion' && x.reviewReceipts[0] === cr));
  assert.ok(review.results.some((x) => x.kind === 'source' && x.claim.includes('Preserve')));
  assert.equal(fs.readFileSync('.agents/knowledge/edit.md', 'utf8'), lesson);
  fs.renameSync('lib/store.ts', 'lib/moved.ts');
  write('lib/moved.ts', '// New contract\nexport function restart() {}');
  const diff = await contextCommand(['map', 'restart', '--diff', 'HEAD']);
  assert.equal(diff.results[0].description, 'New contract');
  assert.equal(diff.changedTotal, 2);
  fs.unlinkSync('lib/moved.ts');
  assert.equal((await contextCommand(['query', 'restart'])).matches, 0);
  const args = ['map', 'readSession'];
  const map = await contextCommand(args);
  assert.equal(map.results[0].imports[0].unresolved, 'external or unknown');
  assert.deepEqual(map, await contextCommand(args));
});

test('HTML publication payload escapes claims, pins links and refuses dirty source', async (t) => {
  const write = fixture(t);
  const args = ['html', 'readSession', '--repo', 'acme/app'];
  const artifact = await contextCommand(args);
  assert.equal(artifact.type, 'embedded_html');
  assert.match(artifact.body, /blob\/[0-9a-f]{40,64}\/ui\/api.ts#L7/);
  assert.match(artifact.body, /&lt;script&gt;/);
  write('new.ts', 'changed');
  await assert.rejects(contextCommand(args), /pending edits/);
});

test('ignored files and symlink targets stay outside retrieval', async (t) => {
  const write = fixture(t);
  write('.gitignore', 'private.js');
  write('private.js', 'function secret() {}');
  fs.symlinkSync('private.js', 'linked.js');
  const answer = await contextCommand(['query', 'secret']);
  assert.deepEqual(answer.skipped, ['linked.js']);
  assert.equal(answer.matches, 0);
});
