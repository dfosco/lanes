import { githubCommand } from './github.js'

export const planHelp = 'plan [--apply]  Read {repo,issue,mode,intent,goals} from stdin. Preview unless --apply.'

function required(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw Error('Missing ' + label)
  return value.trim()
}

function list(value, label) {
  if (!Array.isArray(value) || !value.length) throw Error('Expected nonempty ' + label)
  return value
}

// Accept simple checklists. Only require task identifiers for explicit references.
export function breakdown(input) {
  const { mode = 'validate', intent, goals, exclusions, decisions } = input
  if (!['validate', 'deliver'].includes(mode)) throw Error('Use validate or deliver')
  const lines = ['## Outcome', '', required(intent, 'intent')]
  if (exclusions) lines.push('', '## Out of scope', '', required(exclusions, 'exclusions'))
  if (decisions) lines.push('', '## Decisions and amendments', '', required(decisions, 'decisions'))
  const tasks = [], byId = new Map()
  for (const [i, goal] of list(goals, 'goals').entries()) {
    const title = required(goal.title, 'goal title')
    const checks = list([goal.acceptance].flat(), 'acceptance').map(x => required(x, 'goal acceptance'))
    lines.push('', '## ' + title, '')
    if (goal.why) lines.push(goal.why, '')
    for (const [j, item] of list(goal.tasks, 'tasks for ' + title).entries()) {
      const t = typeof item === 'string' ? { title: item } : item
      const id = t.id ?? 'g' + (i+1) + 't' + (j+1)
      if (typeof id !== 'string' || !/^[a-zA-Z0-9._-]+$/.test(id) || byId.has(id)) throw Error('Invalid or duplicate task ' + id)
      const task = {id, title:required(t.title, 'task title'), goal:title,
        check:required(t.check ?? checks.join(' / '), 'verification for ' + id),
        dependsOn:t.dependsOn ?? [], paths:t.paths ?? [], readOnly:t.readOnly === true}
      for (const key of ['dependsOn','paths']) {
        if (!Array.isArray(task[key]) || task[key].some(x => !required(x,key))) throw Error('Invalid ' + key)
      }
      byId.set(id,task)
      tasks.push(task)
      lines.push('- [ ] **' + id + '** ' + task.title)
      if (t.check) lines.push('  - Verify ' + task.check)
      if (task.dependsOn.length) lines.push('  - Requires ' + task.dependsOn.join(', '))
      if (task.paths.length) lines.push('  - ' + (task.readOnly ? 'Reads ' : 'Owns ') + task.paths.join(', '))
    }
    lines.push('', '**Acceptance**', '', ...checks.map(x => '- ' + x))
  }
  const done = new Set(), waves = []
  while (done.size < tasks.length) {
    const remaining = tasks.filter(t => !done.has(t.id))
    for (const t of remaining) for (const dep of t.dependsOn) {
      if (!byId.has(dep)) throw Error(t.id + ' requires unknown task ' + dep)
    }
    const ready = remaining.filter(t => t.dependsOn.every(id => done.has(id))).map(t => t.id)
    if (!ready.length) throw Error('Dependency cycle involving ' + remaining.map(t => t.id).join(', '))
    ready.forEach(id => done.add(id))
    waves.push(ready)
  }
  lines.push('', '## Sequencing', '', 'Check write ownership before dispatch. Start each task as soon as its prerequisites pass.', '',
    ...waves.map((ids,i) => (i+1) + '. ' + ids.join(', ')))
  return { mode, tasks, waves, body:lines.join('\n') }
}

export async function planCommand(args,input,github=githubCommand) {
  if (args.some(x => x !== '--apply')) throw Error(planHelp)
  const plan = breakdown(input)
  const draft = {type:'plan',name:input.name ?? 'Implementation plan',body:plan.body}
  if (!args.includes('--apply')) return {...plan, draft, dispatchAllowed:false}
  const {repo,issue,parent,expected} = input
  if (!repo || !issue) throw Error('Select the target repository and issue first')
  if (expected) throw Error('To preserve edits, revise an existing plan through github publish with expected and the reconciled Markdown.')
  if (parent) await github(['attach',repo,String(parent),String(issue),'--apply'])
  const result = await github(['publish',repo,String(issue),'--apply'],draft)
  if (!result.published || result.artifact?.body !== draft.body) throw Error('Plan readback failed. Do not dispatch.')
  return {...plan,artifact:result.artifact,dispatchAllowed:plan.mode==='deliver'}
}
