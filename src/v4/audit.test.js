import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {auditCommand,receiptCommand} from './audit.js'

test('audit reconciles claims with real Git and gates receipt publication',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'audit-')), prev=process.cwd()
  process.chdir(dir)
  t.after(()=>{process.chdir(prev);rmSync(dir,{recursive:true,force:true})})
  const git=(...args)=>execFileSync('git',['-c','user.name=test','-c','user.email=test@example.com',...args],{encoding:'utf8'}).trim()
  git('init','-q')
  git('commit','--allow-empty','-qm','base')
  writeFileSync('a','1')
  git('add','a')
  git('commit','-qm','work')
  const candidate=git('rev-parse','HEAD')
  const input={base:'HEAD~',candidate,summary:'Fix',plan:'https://github.com/a/b/issues/1/artifacts/3',planBody:'Check a',
    changes:[{paths:['a'],reason:'Correct value'}],required:['a'],outcomes:[{requirement:'a',status:'delivered',evidence:'verified'}],
    checks:[{name:'test',result:'pass',candidate,evidence:'run 1'}]}
  const audit=(over={})=>auditCommand(['HEAD~'],{...input,...over})
  assert.deepEqual(audit().gaps,[])
  assert.throws(()=>auditCommand(['HEAD','HEAD~'],input),/ancestor/)
  assert.match(audit({planBody:'- [ ] **missing** work'}).gaps.join(' '),/Uncovered/)
  for(const over of [{changes:[]},{required:['b']},{candidate:'old'},{checks:[]},{outcomes:[{status:'waived'}]}])
    assert.equal(audit(over).consistent,false)
  const args=['a/b','1','--apply']
  await assert.rejects(receiptCommand(args,input),/review/)
  input.review={by:'peer',result:'pass',fingerprint:audit().fingerprint}
  const gh=async ([op],draft)=>op==='get'?{type:'plan',html_url:input.plan,body:input.planBody}:draft
  assert.match((await receiptCommand(args,input,gh)).body,/run 1/)
  await assert.rejects(receiptCommand(args,input,async()=>({})),/changed plan/)
  writeFileSync('b','untracked')
  assert.equal(audit().consistent,false)
})
