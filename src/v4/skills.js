import {createHash} from 'node:crypto'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {lstatSync,readFileSync,readdirSync} from 'node:fs'
import {installUserSkill} from 'skillshop/user-install'
import {skillName} from 'skillshop/specifier'
import {assertRegularPath,readInstallationManifest,sameOwner,writeInstallationManifest} from 'skillshop/installation-state'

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

export async function installSkills(home=homedir()) {
  const root=join(home,'.agents','skills')
  assertRegularPath(root)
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

export async function skillsCommand(args) {
  if(args.length!==1 || args[0]!=='install') throw Error('Use lanes skills install')
  const report=await installSkills()
  if(report.preserved.length) console.warn('Preserved existing skills. Review before replacing:',report.preserved.join(', '))
  return report
}
