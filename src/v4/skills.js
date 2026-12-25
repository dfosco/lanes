import {createHash,randomUUID} from 'node:crypto'
import {homedir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {lstatSync,mkdirSync,readFileSync,readdirSync,renameSync,writeFileSync} from 'node:fs'
import library from '../../skillshop.manifest.mjs'

const stat = path => lstatSync(path,{throwIfNoEntry:false})
const digest = data => createHash('sha256').update(data).digest('hex')

function directory(path) {
  const existing = stat(path)
  if (!existing) mkdirSync(path)
  else if (!existing.isDirectory()) throw Error('Refusing to follow a link or replace a file at '+path)
  return path
}

function write(path,data) {
  const temp=join(dirname(path),'.lanes-'+randomUUID())
  writeFileSync(temp,data,{flag:'wx'})
  renameSync(temp,path)
}

// Track only the bytes installed by this package. User files and links take precedence.
function copySkill(source,target) {
  const receipt=join(target,'.lanes-files.json')
  const existing=stat(receipt)
  if (existing && !existing.isFile()) throw Error('Unsafe installation receipt: '+receipt)
  const hashes=existing ? JSON.parse(readFileSync(receipt,'utf8')) : {}
  const kept=[]
  function visit(src,dest,prefix='') {
    for (const entry of readdirSync(src,{withFileTypes:true})) {
      const file=join(dest,entry.name), key=prefix+entry.name
      const old=stat(file)
      if (entry.isDirectory()) {
        if (old && !old.isDirectory()) kept.push(key)
        else visit(join(src,entry.name),directory(file),key+'/')
        continue
      }
      if (!entry.isFile()) throw Error('Unsupported skill source: '+key)
      const data=readFileSync(join(src,entry.name)), hash=digest(data)
      if (old) {
        if (!old.isFile()) { kept.push(key); continue }
        const current=digest(readFileSync(file))
        if (current!==hash && hashes[key]!==current) { kept.push(key); continue }
        if (current!==hash) write(file,data)
      } else writeFileSync(file,data,{flag:'wx'})
      hashes[key]=hash
    }
  }
  visit(source,target)
  write(receipt,JSON.stringify(hashes,null,2)+'\n')
  return kept
}

export function installSkills(home=homedir()) {
  const root=directory(join(directory(join(home,'.agents')),'skills'))
  const installed=[], preserved=[]
  for (const [id,url] of Object.entries(library.skills)) {
    const name=id.slice('skill:'.length), target=join(root,name)
    const old=stat(target)
    if (old && !old.isDirectory()) { preserved.push(name); continue }
    const kept=copySkill(fileURLToPath(url),directory(target))
    if (kept.length) preserved.push(...kept.map(f=>name+'/'+f))
    else installed.push(name)
  }
  return {root,installed,preserved}
}

export function skillsCommand(args) {
  if (args.length!==1 || args[0]!=='install') throw Error('Use lanes skills install')
  const report=installSkills()
  if (report.preserved.length) console.warn('Preserved existing files. Review before replacing:',report.preserved.join(', '))
  return report
}
