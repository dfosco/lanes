import {skillsCommand} from './skills.js'
import {contextCommand,contextHelp} from './context.js'
import {auditCommand,receiptCommand,auditHelp} from './audit.js'
import {streamCommand,streamHelp} from './stream.js'
import {planCommand,planHelp} from './plan.js'
import {readFileSync} from 'node:fs'
import {githubCommand,githubHelp} from './github.js'
import {upgradeCommand,upgradeHelp} from './upgrade.js'

const commands = {skills:skillsCommand,context:contextCommand,audit:auditCommand,receipt:receiptCommand,stream:streamCommand,plan:planCommand,github:githubCommand}
const help = [upgradeHelp,'skills install  Install or repair bundled user skills in configured Skillshop global destinations',contextHelp,auditHelp,streamHelp,planHelp,githubHelp]

export async function run(args) {
  const [name,...rest] = args
  if (!name || ['help','--help','-h'].includes(name) || rest.includes('--help')) {
    console.log('Lanes v4 • JSON on stdin or --input FILE. Use --json for structured output.\n\n'+help.join('\n\n'))
    return
  }
  if (name==='upgrade') return upgradeCommand(rest)
  if (!Object.hasOwn(commands,name)) throw Error('Unknown command: '+name+'. Run lanes --help.')
  const source = rest.indexOf('--input')
  let raw = ''
  if (source !== -1) {
    const file = rest.splice(source,2)[1]
    if (!file) throw Error('Missing --input file')
    raw = readFileSync(file==='-'?0:file,'utf8')
  } else if (!process.stdin.isTTY) raw = readFileSync(0,'utf8')
  const result = await commands[name](rest.filter(x=>x!=='--json'),raw.trim()?JSON.parse(raw):undefined)
  const markdown = result?.draft?.body ?? result?.body ?? result?.markdown
  console.log(!rest.includes('--json') && !rest.includes('--apply') && typeof markdown==='string' ? markdown : JSON.stringify(result,null,2))
  if (result?.consistent===false || result?.report?.consistent===false) process.exitCode=1
}
