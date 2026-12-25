import {createHash} from 'node:crypto'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {lstatSync,readFileSync,readdirSync} from 'node:fs'
import {installUserSkill} from 'skillshop/user-install'
import {skillName} from 'skillshop/specifier'
import {assertRegularPath,readInstallationManifest,sameOwner,stateHome,writeInstallationManifest} from 'skillshop/installation-state'

const library=fileURLToPath(new URL('../../',import.meta.url))
const pkg=JSON.parse(readFileSync(join(library,'package.json'),'utf8'))
const owner={kind:'package',id:pkg.name}
const legacy='.lanes-files.json'
const stat=path=>lstatSync(path,{throwIfNoEntry:false})

// Skillshop 4.1 replaces owned directories. Skip the entire skill if any
// remaining file is custom, edited or linked. Missing files can be repaired.
function fingerprints(dir,prefix='') {
  const files=Object.create(null)
  for(const entry of readdirSync(dir,{withFileTypes:true})) {
    const path=join(dir,entry.name), key=prefix+entry.name
    if(entry.isDirectory()) {
      const nested=fingerprints(path,key+'/')
      if(!nested || !Object.keys(nested).length) return null
      Object.assign(files,nested)
    } else if(entry.isFile()) {
      files[key]=createHash('sha256').update(readFileSync(path)).digest('hex')
    } else return null
  }
  return files
}

function canRefresh(root,name) {
  const target=join(root,name)
  const manifest=readInstallationManifest(root)
  const entry=manifest.skills[name]
  if(entry && !sameOwner(entry.owner,owner)) return false
  const existing=stat(target)
  if(!existing) return true
  if(!existing.isDirectory()) return false
  const files=fingerprints(target)
  if(!files) return false
  let baseline=entry?.files
  if(!entry) {
    // Migrate only intact beta.1 receipts. Never claim an unrelated directory.
    if(!files[legacy] || !files['SKILL.md']) return false
    try { baseline=JSON.parse(readFileSync(join(target,legacy),'utf8')) }
    catch { return false }
    delete files[legacy]
  }
  if(!baseline || Object.keys(files).some(key=>files[key]!==baseline[key])) return false
  if(!entry) {
    manifest.skills[name]={owner,files}
    writeInstallationManifest(root,manifest)
  }
  return true
}

// Skillshop 4.1 exports its state directory but keeps its CLI agent mapping private.
function globalTargets(home) {
  const file=join(stateHome(),'config.json')
  const shared=join(home,'.agents','skills')
  if(!stat(file)) return [shared]
  let config
  try { config=JSON.parse(readFileSync(file,'utf8')) }
  catch(error) { throw Error('Cannot read '+file+': '+error.message) }
  const known=['claude','codex','opencode','others']
  if(config?.configVersion!==1 || !Array.isArray(config.agents) || !config.agents.length ||
     config.agents.some(agent=>!known.includes(agent))) {
    throw Error('Unsupported Skillshop configuration in '+file)
  }
  return [...new Set(config.agents.map(agent=>agent==='claude'?join(home,'.claude','skills'):shared))]
}

async function installAt(root) {
  const installed=[],preserved=[]
  for(const specifier of pkg.skillshop.userInstall) {
    const name=skillName(specifier)
    if(!canRefresh(root,name)) { preserved.push(name); continue }
    const result=await installUserSkill({library,specifier,userSkillsDir:root})
    const manifest=readInstallationManifest(root)
    manifest.skills[name].files=fingerprints(result.sourceDir)
    writeInstallationManifest(root,manifest)
    installed.push(name)
  }
  return {root,installed,preserved}
}

export async function installSkills(home=homedir()) {
  const roots=globalTargets(home)
  for(const root of roots) assertRegularPath(root)
  const targets=[]
  for(const root of roots) targets.push(await installAt(root))
  return targets.length===1 ? targets[0] : {targets}
}

export async function skillsCommand(args) {
  if(args.length!==1 || args[0]!=='install') throw Error('Use lanes skills install')
  const report=await installSkills()
  for(const {root,preserved} of report.targets ?? [report]) {
    if(preserved.length) console.warn('Preserved existing skills in '+root+'. Review before replacing:',preserved.join(', '))
  }
  return report
}
