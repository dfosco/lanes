import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextWave, runStream, streamCommand } from './stream.js'

const tasks = ['slow','fast','later','urgent'].map(id => ({id, title:id, paths:['src/'+id]}))
const plan = 'https://github.com/example/repo/issues/1/artifacts/3'
const input = {plan, tasks, limit:2, mode:'deliver', dispatchAllowed:true}
const result = id => ({type:'result', id, evidence:{candidate:'tree1', check:'ok'}})

function simulation(events, overrides = {}) {
  const calls = []
  const host = {
    readPlan(url) { assert.equal(url,plan); calls.push('read'); return true },
    capacity: () => 2,
    spawn(task) {
      assert.equal(calls.at(-1), 'read')
      assert.equal(task.plan,plan)
      calls.push('spawn '+task.id)
      return task.id+'-'+calls.length
    },
    wait(owners) {
      const event = events.shift()
      assert.ok(event,'unexpected wait')
      return {handle:owners.get(event.id), ...event}
    },
    steer(handle, message) { calls.push('steer '+message); return true },
    close(handle) { calls.push('close '+handle.split('-')[0]); return true },
    verify(task, evidence) { calls.push('verify '+task.id); return evidence.check === 'ok' },
    ...overrides
  }
  return {host, calls}
}

test('space, scope and real prerequisites are independent constraints', () => {
  const tasks = [
    {id:'write',paths:['src/core']},
    {id:'overlap',paths:['SRC/foo/../core/one.js']},
    {id:'peer',paths:['src/core-extra']},
    {id:'review',readOnly:true},
    {id:'integrate',dependsOn:['write','peer']}
  ]
  const next = streamCommand(['next'],{tasks,limit:8,hostLimit:3,active:['write']})
  assert.deepEqual(next.dispatch,['peer','review'])
  assert.deepEqual(next.waiting.map(t=>t.reason),['Writes overlap write','Requires write, peer'])
  assert.deepEqual(nextWave({tasks,verified:['write','peer'],limit:5}).dispatch,['overlap','review'])
  assert.throws(()=>nextWave({tasks,limit:5,active:['write','overlap']}),/Conflicting/)
  assert.throws(()=>nextWave({tasks:[{id:'a',dependsOn:['a']}],limit:1}),/cycle/)
  assert.throws(()=>nextWave({tasks:[{id:'a',paths:['../escape']}],limit:1}),/outside/)
})

test('mode, authorization, readback and native capabilities gate launches',async () => {
  const {host,calls} = simulation([],{readPlan:()=>false})
  assert.deepEqual(nextWave({...input,dispatchAllowed:false}).dispatch,[])
  assert.equal((await runStream({...input,mode:'validate'},host)).status,'plan-only')
  assert.equal((await runStream({...input,dispatchAllowed:false},host)).status,'plan-only')
  assert.equal((await runStream(input,{})).status,'handoff')
  assert.equal((await runStream(input,host)).status,'reconcile')
  assert.deepEqual(calls,[])
})

test('a slower worker stays active across a steer, reprioritization, refill and correction',async () => {
  const {host,calls} = simulation([
    {type:'steer',id:'slow',message:'preserve API'},
    {type:'priority',id:'urgent',priority:5},
    result('fast'), result('urgent'),
    {type:'failed',id:'later',reason:'failed build'},
    result('later'), result('slow')
  ])
  const output = await runStream(input,host)
  assert.equal(output.status,'review')
  assert.deepEqual(output.verified,['fast','urgent','later','slow'])
  assert.deepEqual(calls.filter(c=>c!=='read'&&!c.startsWith('verify')),[
    'spawn slow','spawn fast','steer preserve API','close fast','spawn urgent',
    'close urgent','spawn later','close later','spawn later','close later','close slow'
  ])
})

test('integration failure triggers correction and fresh evidence before review',async () => {
  const tasks = [input.tasks[0],{id:'integration',dependsOn:['slow']}]
  const bad = {...result('integration'),evidence:{check:'failed'}}
  const {host,calls} = simulation([result('slow'),bad,result('integration')])
  const output = await runStream({...input,tasks},host)
  assert.equal(output.status,'review')
  assert.equal(calls.filter(c=>c==='verify integration').length,2)
  const summary = {id:'integration',type:'result',summary:'all good'}
  const blocked = await runStream({...input,tasks},simulation([result('slow'),summary,summary]).host)
  assert.equal(blocked.status,'blocked')
  assert.deepEqual(blocked.verified,['slow'])
})

test('unknown ownership or unconfirmed steering stops reassignment',async () => {
  for (const [type,opts] of [['steer',{steer:()=>false}],['stalled',{}],['result',{close:()=>false}]]) {
    const {host} = simulation([{type,id:'slow'}],opts)
    const out = await runStream(input,host)
    assert.equal(out.status,'reconcile')
    assert.deepEqual(out.active,['slow','fast'])
  }
  const {host} = simulation([],{spawn:()=>false})
  assert.equal((await runStream(input,host)).status,'blocked')
})
