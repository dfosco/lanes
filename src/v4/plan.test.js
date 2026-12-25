import test from 'node:test'
import assert from 'node:assert/strict'
import {planCommand,breakdown} from './plan.js'

const input={repo:'a/b',issue:19,parent:18,intent:'Restore publishing',goals:[
  {title:'Read and publish',acceptance:['Fresh reader gets original text'],tasks:[
    {id:'read',title:'Read artifacts',paths:['reader']},{id:'write',title:'Post artifact',paths:['writer']},
    {id:'integration',title:'Check round trip',dependsOn:['read','write']}]}
]}
test('same breakdown in both modes, publication precedes delivery',async()=>{
  const calls=[]
  const gh=async (args,draft)=>{calls.push(args[0]);return {published:true,artifact:draft}}
  const preview=await planCommand([],{...input,mode:'deliver'},gh)
  assert.equal(preview.dispatchAllowed,false)
  assert.deepEqual(calls,[])
  const a=await planCommand(['--apply'],input,gh)
  const b=await planCommand(['--apply'],{...input,mode:'deliver'},gh)
  assert.equal(a.body,b.body)
  assert.deepEqual(a.waves,[['read','write'],['integration']])
  assert.equal(a.dispatchAllowed,false)
  assert.equal(b.dispatchAllowed,true)
  assert.deepEqual(calls,['attach','publish','attach','publish'])
  await assert.rejects(planCommand(['--apply'],input,async()=>({published:true})),/readback/)
})
test('simple task inherits acceptance, invalid breakdowns fail before publication',()=>{
  const run=tasks=>breakdown({intent:'Fix',goals:[{title:'Recovery',acceptance:'Works',tasks}]})
  assert.equal(run(['Fix recovery']).tasks[0].check,'Works')
  assert.throws(()=>run([{title:'A',dependsOn:['missing']}]),/unknown/)
  assert.throws(()=>run([{title:'A',id:'a',dependsOn:['a']}]),/cycle/)
  assert.throws(()=>run([]),/nonempty/)
})
test('refuse destructive regeneration of a hand-edited plan',async()=>{
  await assert.rejects(planCommand(['--apply'],{...input,expected:{body:'human edits'}}),/preserve edits/)
  assert.throws(()=>breakdown({...input,goals:[{...input.goals[0],acceptance:[]}]}),/acceptance/)
})
