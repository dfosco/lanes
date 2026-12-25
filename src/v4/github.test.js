import test from 'node:test';
import assert from 'node:assert/strict';
import { githubCommand } from './github.js';

const repo = 'example/app';
const issue = 'repos/example/app/issues/1';
const url = 'https://github.com/' + repo;
const plan = { name: 'Plan', type: 'plan', body: '## Intent\n- [ ] task' };
const receipt = { name: 'CR — delivery', type: 'generic', body: 'Evidence', pr: 2 };
function fixture() {
  const saved = new Map(), writes = [], children = [], comments = [];
  let denied, timeout, conflict;
  const item = n => ({ id: 7000000000 + n, number: n, pull_request: n === 2 ? {} : null,
    html_url: url + (n === 2 ? '/pull/' : '/issues/') + n });
  async function api(endpoint, method = 'GET', data) {
    const [path, query] = endpoint.split('?');
    if (method !== 'GET') writes.push([path,method,data]);
    if (path === issue + '/sub_issues') {
      if (method === 'POST') {
        assert.deepEqual(data,{ sub_issue_id: item(3).id, replace_parent:false });
        children.push(item(3));
      }
      return children;
    }
    if (path.endsWith('/parent')) return item(1);
    if (path.endsWith('/comments')) {
      if (method === 'POST') comments.push(data);
      return comments;
    }
    if (path.endsWith('/timeline')) return [{source:{issue:item(2)}}];
    if (path.endsWith('/pulls/2')) return { head: {sha:'a'.repeat(40)} };
    if (path.endsWith('/check-runs')) return {check_runs:[{conclusion:'failure'}]};
    if (path.endsWith('/statuses')) return [];
    if (/issues\/\d+$/.test(path)) return item(Number(path.split('/').pop()));
    const [, n, num] = path.match(/issues\/(\d+)\/artifacts(?:\/(\d+))?$/);
    const list = saved.get(n) ?? [];
    if (method === 'POST') {
      if (denied === n) throw Object.assign(new Error('Forbidden'), {status:403});
      list.push({ ...data, number: list.length+1, html_url: url + '/issues/' + n + '/artifacts/' + (list.length+1) });
      saved.set(n,list);
      if (timeout) throw new Error('timeout');
    }
    if (num) {
      const current = list[Number(num)-1];
      if (method === 'PATCH') Object.assign(current, data);
      if (conflict) current.body = 'concurrent edit';
      return {artifact: {...current}, versions: []};
    }
    const start = (Number(new URLSearchParams(query).get('page'))-1)*100;
    return list.slice(start, start+100);
  }
  return { saved, writes, comments,
    deny: n => denied = n, interrupt: () => timeout = true, conflict: () => conflict = true,
    run: (op, input, ...args) => githubCommand([op,repo,'1',...args],input,api),
    publish: input => githubCommand(['publish',repo,'1','--apply'],input,api) };
}

test('offline preview, interrupted POST, repeated invocation and safe revisions', async () => {
  const f = fixture();
  assert.equal((await f.run('publish', plan)).published, false);
  assert.equal(f.writes.length,0);
  f.interrupt();
  const {artifact} = await f.publish(plan);
  assert.deepEqual((await f.publish(plan)).artifact,artifact);
  assert.equal(f.writes.length,1);
  const edit = {...plan,body:'amended',number:1,expected:artifact};
  await f.publish(edit);
  assert.deepEqual(f.writes.at(-1)[2],{body:'amended'});
  f.conflict();
  await assert.rejects(f.publish(edit),/concurrent edits/);
  assert.equal(f.writes.length,2);
});
test('refuse duplicate plans across pages', async () => {
  const f = fixture();
  f.saved.set('1',[plan,...Array(99).fill(receipt),plan]);
  await assert.rejects(f.publish(plan),/Ambiguous/);
  assert.equal(f.writes.length,0);
});
test('missing permissions leave a proposal unpublished', async () => {
  const f = fixture();
  f.deny('1');
  await assert.rejects(f.publish(plan), /Forbidden/);
  assert.equal(f.saved.size,0);
});
test('PR and issue fallback each have one receipt and a verified cross-link', async () => {
  for (const host of [1,2]) {
    const f = fixture();
    if (host === 1) f.deny('2');
    const result = await f.publish(receipt);
    assert.equal(result.host,host);
    assert.equal(result.artifact.name,'CR - delivery');
    f.deny(null);
    await f.publish(receipt);
    assert.equal(f.saved.size,1);
    assert.deepEqual(f.comments,[{body:'Change receipt: '+result.artifact.html_url}]);
  }
});
test('read back native hierarchy and failed checks on resume', async () => {
  const f = fixture();
  await f.run('attach',{},'3','--apply');
  await f.run('attach',{},'3','--apply');
  assert.equal(f.writes.length,1);
  const context = await f.run('resume');
  assert.equal(context.children[0].number,3);
  assert.equal(context.pulls[0].checks[0].conclusion,'failure');
  assert.match(context.gaps.join(" "),/No plan/);
});
test('a PR read failure or wrong candidate never creates an issue receipt', async () => {
  const f = fixture()
  await assert.rejects(f.publish({...receipt,candidate:'b'.repeat(40)}), /candidate differs/)
  assert.equal(f.writes.length,0)
  const api=async path=>{
    if(path.endsWith('/issues/1')) return {number:1,html_url:url+'/issues/1'}
    if(path.endsWith('/issues/2')) return {number:2,html_url:url+'/pull/2',pull_request:{}}
    if(path.includes('/issues/1/artifacts?')) return []
    if(path.includes('/issues/2/artifacts?')) return [{name:'CR - delivery',number:1}]
    if(path.endsWith('/issues/2/artifacts/1')) throw Object.assign(Error('Missing receipt access'),{status:403})
    assert.fail('Unexpected write '+path)
  }
  await assert.rejects(githubCommand(['publish',repo,'1','--apply'],receipt,api),/Missing receipt access/)
})
