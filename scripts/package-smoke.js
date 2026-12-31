import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const temp=mkdtempSync(join(tmpdir(),'lanes-install-'))
const cwd=join(temp,'app')
const env={...process.env,HOME:temp,SKILLSHOP_HOME:join(temp,'skillshop'),LANES_HOME:join(temp,'private'),CLIPS_HOME:join(temp,'clips')}
const run=(bin,args,input)=>execFileSync(bin,args,{cwd,env,encoding:'utf8',input:input?JSON.stringify(input):''})
try {
  mkdirSync(cwd)
  const [pack]=JSON.parse(execFileSync('npm',['pack','--json','--silent','--pack-destination',temp]))
  const paths=pack.files.map(f=>f.path)
  assert.ok(!paths.some(x=>/^(plugins|src\/(commands|lib))\/|\.test\.js$/.test(x)))
  const install=['install','--prefer-offline','--ignore-scripts=false','--no-audit','--no-fund',join(temp,pack.filename)]
  const skills=join(env.HOME,'.agents','skills')
  const claude=join(env.HOME,'.claude','skills')
  const configure=agents=>writeFileSync(join(env.SKILLSHOP_HOME,'config.json'),JSON.stringify({configVersion:1,agents}))
  mkdirSync(env.SKILLSHOP_HOME)
  configure(['claude','codex','opencode','others'])
  run('npm',[...install,'--prefix',temp])
  assert.ok(!existsSync(skills)&&!existsSync(claude),'Local dependencies must not install user skills')
  rmSync(join(env.SKILLSHOP_HOME,'config.json'))
  const root=join(temp,'node_modules/@dfosco/lanes')
  const cli=join(temp,'node_modules/.bin/lanes')
  const manifest=(await import(pathToFileURL(join(root,'skillshop.manifest.mjs')))).default
  const expected=['lane-audit','lane-curator','lane-manager','lane-radar','lane-worker','lanes','lanes-stack']
  assert.deepEqual(Object.keys(manifest.skills).sort(),expected.map(name=>'skill:'+name))
  for(const path of Object.values(manifest.skills)) assert.ok(existsSync(new URL('SKILL.md',path)))
  assert.equal(run(cli,['--version']).trim(),pack.version)
  const prefix=join(temp,'global prefix')
  const globalCli=join(prefix,'bin','lanes')
  const installGlobal=()=>run('npm',[...install,'--global','--prefix',prefix])
  const skillFile=(name,dir=skills)=>join(dir,name,'SKILL.md')
  const verifySkill=(name,dir=skills)=>assert.equal(readFileSync(skillFile(name,dir),'utf8'),
    readFileSync(new URL('SKILL.md',manifest.skills['skill:'+name]),'utf8'),name)
  installGlobal()
  assert.equal(run(globalCli,['--version']).trim(),pack.version)
  const lock=join(skills,'.skillshop-lock')
  const readLock=(dir=skills)=>JSON.parse(readFileSync(join(dir,'.skillshop-lock'),'utf8'))
  const verifyManaged=(dir=skills)=>{
    const state=readLock(dir)
    for(const key of Object.keys(manifest.skills)) {
      const name=key.slice('skill:'.length)
      verifySkill(name,dir)
      assert.deepEqual(state.skills[name].owner,{kind:'package',id:'@dfosco/lanes'},name)
    }
  }
  verifyManaged()
  const alias=readFileSync(skillFile('lanes'),'utf8')
  assert.match(alias,/Always read and follow \[Lane Manager\]\(\.\.\/lane-manager\/SKILL\.md\)/i)
  const stack=readFileSync(skillFile('lanes-stack'),'utf8')
  assert.match(stack,/^name: lanes-stack$/m)
  assert.match(stack,/single agent session/i)
  assert.match(stack,/one PR stack/i)
  assert.match(stack,/first safe implementation break/i)
  assert.ok(!existsSync(claude),'Unconfigured installs use the shared directory only')

  // Simulate npm with a different default prefix and disabled lifecycle scripts.
  const npmBin=join(temp,'upgrade-bin')
  mkdirSync(npmBin)
  const npmLog=join(temp,'upgrade-npm.json')
  writeFileSync(join(npmBin,'npm'), `#!/usr/bin/env node
require('node:fs').writeFileSync(process.env.LANES_TEST_NPM_LOG, JSON.stringify({
  args: process.argv.slice(2), prefix: process.env.npm_config_prefix,
}))
process.exit(Number(process.env.LANES_TEST_NPM_EXIT || 0))
`, {mode:0o755})
  const upgradeEnv={...env,PATH:npmBin+':'+env.PATH,
    npm_config_prefix:join(temp,'different prefix'),npm_config_ignore_scripts:'true',
    LANES_TEST_NPM_LOG:npmLog}
  const upgrade=(bin=globalCli,flags={})=>spawnSync(bin,['upgrade'],{
    cwd,env:{...upgradeEnv,...flags},encoding:'utf8',input:'',timeout:15000,
  })
  rmSync(join(skills,'lane-manager'),{recursive:true})
  const localUpgrade=upgrade(cli)
  assert.equal(localUpgrade.status,1,localUpgrade.stderr)
  assert.match(localUpgrade.stderr,/npm global installation/)
  assert.ok(!existsSync(npmLog))
  const failedUpgrade=upgrade(globalCli,{LANES_TEST_NPM_EXIT:'7'})
  assert.equal(failedUpgrade.status,1,failedUpgrade.stderr)
  assert.match(failedUpgrade.stderr,/package upgrade failed: exit 7/)
  assert.ok(!existsSync(skillFile('lane-manager')))
  const successfulUpgrade=upgrade()
  assert.equal(successfulUpgrade.status,0,successfulUpgrade.stderr)
  assert.deepEqual(JSON.parse(readFileSync(npmLog,'utf8')),{
    args:['install','--global','@dfosco/lanes@latest'],prefix:realpathSync(prefix),
  })
  verifyManaged()

  // Simulate beta.1's per-skill receipt in a home without a Skillshop lock.
  rmSync(skills,{recursive:true})
  const legacy=join(skills,'lanes')
  mkdirSync(legacy,{recursive:true})
  const original=readFileSync(new URL('SKILL.md',manifest.skills['skill:lanes']))
  writeFileSync(skillFile('lanes'),original)
  writeFileSync(join(legacy,'.lanes-files.json'),JSON.stringify({
    'SKILL.md':createHash('sha256').update(original).digest('hex')
  }))
  installGlobal()
  verifyManaged()

  const state=readLock()
  const foreign={kind:'package',id:'@example/another-package'}
  state.skills['lane-radar'].owner=foreign
  writeFileSync(lock,JSON.stringify(state))
  const edited=skillFile('lane-manager')
  writeFileSync(edited,'local changes')
  rmSync(join(skills,'lane-audit'),{recursive:true})
  configure(['claude','codex','opencode','others'])
  installGlobal()
  verifyManaged(claude)
  verifySkill('lane-audit')
  assert.equal(readFileSync(edited,'utf8'),'local changes')
  const claudeEdited=skillFile('lane-worker',claude)
  writeFileSync(claudeEdited,'Claude changes')
  rmSync(join(claude,'lane-manager'),{recursive:true})
  rmSync(join(skills,'lane-worker'),{recursive:true})
  run(globalCli,['skills','install'])
  verifySkill('lane-worker')
  verifySkill('lane-manager',claude)
  assert.equal(readFileSync(claudeEdited,'utf8'),'Claude changes')
  assert.equal(readFileSync(edited,'utf8'),'local changes')
  assert.deepEqual(readLock().skills['lane-radar'].owner,foreign)
  verifySkill('lane-radar')

  configure(['claude'])
  rmSync(skills,{recursive:true})
  rmSync(claude,{recursive:true})
  installGlobal()
  verifyManaged(claude)
  assert.ok(!existsSync(skills),'Claude-only postinstall must skip the shared directory')
  rmSync(join(claude,'lane-worker'),{recursive:true})
  run(globalCli,['skills','install'])
  verifyManaged(claude)
  assert.ok(!existsSync(skills),'Claude-only repair must skip the shared directory')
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
  console.log('Skillshop ownership, beta.1 migration, foreign ownership, local isolation, mixed and Claude-only global installs, repair, edit preservation, planning, source discovery and legacy isolation passed')
} finally {rmSync(temp,{recursive:true,force:true})}
