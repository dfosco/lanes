import {test} from 'node:test'
import assert from 'node:assert/strict'
import {githubCommand} from './github.js'
import {planCommand} from './plan.js'
import {runStream} from './stream.js'

// The fake transport is the only durable state shared across sessions.
test('plan, resume, steer, recover a failed integration and read back a CR', async()=>{
  const repo='example/app', url='https://github.com/'+repo+'/issues/1'
  const saved=[]
  const api=async (path,method,data)=>{
    if(path.endsWith('/issues/1'))return {number:1,html_url:url,body:'Keep intent'}
    if(path.endsWith('/artifacts')&&method==='POST'){
      const number=saved.length+1
      saved.push({...data,number,html_url:url+'/artifacts/'+number})
      return saved.at(-1)
    }
    if(path.includes('/artifacts?'))return saved
    if(path.includes('/artifacts/'))return {artifact:saved.at(Number(path.split('/').pop())-1)}
    assert.match(path,/\/(timeline|comments|sub_issues)\?/)
    return []
  }
  const gh=(args,input)=>githubCommand(args,input,api)
  const request={repo,issue:1,intent:'Keep intent',goals:[{title:'Cross-module delivery',acceptance:'Works together',
    tasks:[{id:'a',title:'Read',paths:['read']},{id:'b',title:'Write',paths:['write']},
      {id:'c',title:'Integrate',dependsOn:['a','b']}]}]}
  const proposal=await planCommand(['--apply'],request,gh)
  assert.equal(proposal.dispatchAllowed,false)
  const resume=()=>gh(['resume',repo,'1'])
  const prior=await resume()
  assert.equal(prior.issue.body,request.intent)
  assert.equal(prior.artifacts[0].body,proposal.body)
  const delivery=await planCommand(['--apply'],{...request,mode:'deliver'},gh)
  const events=['steer','result','result','failed','result']
  const launches=[]
  const result=await runStream({...delivery,limit:2},{
    readPlan:async(link,expected)=>(await resume()).artifacts.find(a=>a.html_url===link)?.body===expected.body,
    capacity:()=>2,spawn:t=>{launches.push(t.id);return t.id},
    wait:owners=>{const [id,handle]=owners.entries().next().value
      return {id,handle,type:events.shift(),message:'Preserve formatting',evidence:'observed'}},
    steer:(_,message)=>message==='Preserve formatting',verify:(_,e)=>e==='observed',close:()=>true
  })
  assert.equal(result.status,'review')
  assert.deepEqual(launches,['a','b','c','c'])
  await gh(['publish',repo,'1','--apply'],{type:'generic',name:'CR - delivery',body:'Read, write, then retest integration'})
  assert.deepEqual((await resume()).artifacts.map(a=>a.type),['plan','generic'])
})
