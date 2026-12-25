// Explicit, read-only qualification against the public migration fixture.
import assert from 'node:assert/strict'
import {githubCommand} from '../src/v4/github.js'
const repo='dfosco/lanes'
// Read checks and reviews on demand during release audit. This fixture only needs issues and artifacts.
const root=await githubCommand(['resume',repo,'18'],{scope:'plan'})
const lanes=[19,20,21,22,23,24]
assert.deepEqual(root.children.map(x=>x.number).sort(),lanes)
let goals=0,tasks=0
for(const n of [18,...lanes]){
  const item=n===18?root:await githubCommand(['resume',repo,String(n)],{scope:'plan'})
  const plans=item.artifacts.filter(a=>a.type==='plan')
  assert.equal(plans.length,1)
  const [plan]=plans
  assert.ok(item.issue.body.includes(plan.html_url))
  if(n!==18){
    goals+=(plan.body.match(/^## Goal \d+/gm)??[]).length
    tasks+=(plan.body.match(/^- \[[ xX]\]/gm)??[]).length
  }
  console.log(plan.html_url)
}
assert.equal(goals,13)
assert.equal(tasks,50)
console.log('Verified 6 native sub-issues, 7 plans, 13 goals and 50 tasks')
