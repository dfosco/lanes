import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const temp=mkdtempSync(join(tmpdir(),'lanes-install-'))
const cwd=join(temp,'app')
const env={...process.env,HOME:temp,LANES_HOME:join(temp,'private'),CLIPS_HOME:join(temp,'clips')}
const run=(bin,args,input)=>execFileSync(bin,args,{cwd,env,encoding:'utf8',input:input?JSON.stringify(input):''})
try {
  mkdirSync(cwd)
  const [pack]=JSON.parse(execFileSync('npm',['pack','--json','--silent','--pack-destination',temp]))
  const paths=pack.files.map(f=>f.path)
  assert.ok(!paths.some(x=>/^(plugins|src\/(commands|lib))\/|\.test\.js$/.test(x)))
  run('npm',['install','--prefix',temp,'--offline','--ignore-scripts','--no-audit','--no-fund',join(temp,pack.filename)])
  const root=join(temp,'node_modules/@dfosco/lanes')
  const cli=join(temp,'node_modules/.bin/lanes')
  const manifest=(await import(pathToFileURL(join(root,'skillshop.manifest.mjs')))).default
  assert.equal(Object.keys(manifest.skills).length,6)
  for(const path of Object.values(manifest.skills)) assert.ok(existsSync(new URL('SKILL.md',path)))
  assert.equal(run(cli,['--version']).trim(),pack.version)
  const input={intent:'Cross-module delivery',goals:[{title:'Verify reads',tasks:['Read','Integrate'],acceptance:'Original body restored'}]}
  const preview=JSON.parse(run(cli,['plan','--json'],input))
  assert.equal(preview.dispatchAllowed,false)
  assert.equal(preview.tasks.length,2)
  for (const dir of ['.lanes','.clips',env.LANES_HOME,env.CLIPS_HOME]) {
    const path=join(dir.startsWith('.')?cwd:'',dir)
    assert.ok(!existsSync(path))
    mkdirSync(path)
    writeFileSync(join(path,'legacy'),'private')
  }
  run('git',['init','-q'])
  writeFileSync(join(cwd,'example.js'),'/** Verify original Markdown */\nexport function readArtifact() {}')
  const context=JSON.parse(run(cli,['context','query','readArtifact','--json']))
  assert.equal(context.results[0].symbol,'readArtifact')
  assert.equal(run(cli,['plan'],input).trim(),preview.body)
  for(const path of [join(cwd,'.lanes'),join(cwd,'.clips'),env.LANES_HOME,env.CLIPS_HOME])
    assert.equal(readFileSync(join(path,'legacy'),'utf8'),'private')
  console.log('Offline install, six skills, planning, source discovery and legacy isolation passed')
} finally {rmSync(temp,{recursive:true,force:true})}
