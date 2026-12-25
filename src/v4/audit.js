import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {githubCommand} from './github.js'

export const auditHelp = `audit BASE [HEAD]  Compare a committed range with receipt evidence on stdin
receipt OWNER/REPO ISSUE [--apply]  Audit {base,head,...} and prepare or publish a CR`

function git(...args) {
  return execFileSync('git',args,{maxBuffer:32*1024*1024,encoding:'utf8'})
}
const resolve = ref => git('rev-parse','--verify','--end-of-options',ref+'^{commit}').trim()
const split = s => s.split('\0').filter(Boolean)
const text = s => typeof s === 'string' && s.trim()

// Structural reconciliation only. A reviewer must inspect behavior, claims and evidence.
export function auditCommand([base,head='HEAD',...extra],input={}) {
  if (!base || extra.length) throw Error(auditHelp)
  const from = resolve(base), to = resolve(head)
  try { git('merge-base','--is-ancestor',from,to) }
  catch { throw Error('Use an ancestor of the candidate as the base') }
  const files = split(git('diff','--name-only','--no-renames','-z',from,to))
  const dirty = split(git('status','--porcelain=v1','-z','--untracked-files=all'))
  const gaps = []
  if (!files.length) gaps.push('Empty candidate')
  if (dirty.length) gaps.push('Uncommitted changes require separate verification')
  if (input.candidate !== to) gaps.push('Missing or stale candidate. Supply the verified full commit.')
  if (!text(input.plan) || !text(input.summary)) gaps.push('Missing plan URL or implementation summary')
  const claims = input.changes ?? []
  const covered = new Set(claims.flatMap(c => text(c.reason) ? c.paths : []))
  for (const path of files) if (!covered.has(path)) gaps.push('Unexplained change: '+path)
  for (const path of covered) if (!files.includes(path)) gaps.push('Absent change: '+path)
  const checks = input.checks ?? []
  if (!checks.length) gaps.push('Missing verification')
  for (const check of checks) {
    if (!text(check.name) || !text(check.evidence) || check.candidate !== to || check.result !== 'pass')
      gaps.push('Failed, unverified or stale check: '+check.name)
  }
  const outcomes = input.outcomes ?? []
  if (!outcomes.length) gaps.push('Missing plan coverage')
  for (const item of outcomes) {
    if (!text(item.requirement) || !text(item.evidence) ||
        !(item.status === 'delivered' || (item.status === 'waived' && text(item.authority))))
      gaps.push('Unresolved outcome: '+item.requirement)
  }
  const planned = [...(input.planBody ?? '').matchAll(/^- \[[ xX]\] \*\*([\w.-]+)\*\*/gm)].map(m=>m[1])
  if (!Array.isArray(input.required) || !input.required.length) gaps.push('List the required outcomes')
  for (const id of new Set([...(input.required ?? []), ...planned])) {
    if (!outcomes.some(item => item.requirement === id)) gaps.push('Uncovered requirement: '+id)
  }
  const commits = git('rev-list',from+'..'+to).trim().split('\n').filter(Boolean)
  const fingerprint = createHash('sha256').update(JSON.stringify([from,to,input.plan,input.planBody,input.summary,claims,outcomes,checks,input.deviations,input.limitations,input.required])).digest('hex')
  return {base:from,head:to,files,dirty,commits,gaps,fingerprint,consistent:gaps.length===0}
}

export async function receiptCommand([repo,issue,...flags],input={},github=githubCommand) {
  if (!repo || !issue || flags.some(f => f!=='--apply')) throw Error(auditHelp)
  const report = auditCommand([input.base,input.head],input)
  const apply = flags.includes('--apply')
  const review = input.review
  if (apply && (!report.consistent || !text(review?.by) || review?.fingerprint!==report.fingerprint || review?.result!=='pass'))
    throw Error('Resolve audit gaps and supply an independent review of this fingerprint before publishing')
  const body = [
    '## Implementation',input.summary,'Plan: '+input.plan,
    'Range: '+report.base+'..'+report.head,
    'Commits: '+report.commits.join(', '),
    ...(input.changes??[]).map(c=>c.paths.join(', ')+' — '+c.reason),
    '## Outcomes',...(input.outcomes??[]).map(o=>[o.requirement,o.status,o.evidence,o.authority].filter(Boolean).join(' — ')),
    '## Verification',...(input.checks??[]).map(c=>c.name+' — '+c.result+' — '+c.evidence),
    input.deviations && '## Deviations\n\n'+input.deviations,
    input.limitations && '## Limitations\n\n'+input.limitations,
    review && 'Independent review: '+review.by+' — '+review.result+' — '+review.fingerprint
  ].filter(Boolean).join('\n\n')
  const draft={type:'generic',candidate:report.head,name:input.name??'CR - Implementation',body,pr:input.pr,
    expected:input.expected,number:input.expected?.number,host:input.host}
  if (!apply) return {report,draft,published:false}
  if (resolve('HEAD')!==report.head) throw Error('Check out the verified candidate first')
  if (!text(input.planBody)) throw Error('Missing originating plan body')
  if (!input.plan.startsWith('https://github.com/'+repo+'/issues/'+issue+'/artifacts/')) throw Error('Expected the originating plan on this issue')
  const plan=await github(['get',repo,issue,input.plan.split('/').pop()])
  if (plan.type!=='plan' || plan.html_url!==input.plan || plan.body!==input.planBody) throw Error('Missing or changed plan. Reconcile again.')
  return github(['publish',repo,issue,'--apply'],draft)
}
