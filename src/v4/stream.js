import { posix } from 'node:path'

export const streamHelp = 'lanes stream next — suggest a conflict-free wave from JSON {tasks,limit,hostLimit?,active?,verified?}. No agent launches or writes.'

function requireValue(condition, message) {
  if (!condition) throw new Error(message)
}

// Literal workspace paths only. Unknown write scope reserves the whole checkout.
function writes(task) {
  if (task.readOnly === true) return []
  if (task.paths == null) return ['.']
  requireValue(Array.isArray(task.paths), 'Expected paths array')
  if (!task.paths.length) return ['.']
  return task.paths.map(path => {
    requireValue(typeof path === 'string' && path && !/[?*\[\]\\]/.test(path),
      'Use literal workspace paths')
    const p = posix.normalize(path).replace(/\/$/, '')
    requireValue(p && !p.startsWith('/') && !/^[a-z]:|^\.\.(\/|$)/i.test(p), 'Path outside workspace')
    return p.normalize().toLowerCase()
  })
}

function overlap(a, b) {
  return a === '.' || b === '.' || a === b || a.startsWith(b + '/') || b.startsWith(a + '/')
}

/** Compute one dispatch decision from current host facts. Never persist an assignment. */
export function nextWave({tasks, limit, hostLimit = limit, active = [], verified = [], dispatchAllowed, mode}) {
  for (const n of [limit, hostLimit]) requireValue(Number.isSafeInteger(n) && n >= 0, 'Expected nonnegative capacity')
  requireValue([tasks, active, verified].every(Array.isArray), 'Expected arrays for tasks, active and verified')
  const byId = new Map()
  for (const task of tasks) {
    requireValue(typeof task.id === 'string' && task.id.trim() && !byId.has(task.id), 'Missing or duplicate task ID')
    requireValue(Array.isArray(task.dependsOn ?? []), 'Expected dependsOn array')
    requireValue(Number.isFinite(task.priority ?? 0), 'Expected numeric priority')
    byId.set(task.id, task)
  }
  const visiting = new Set(), seen = new Set()
  function check(id) {
    if (seen.has(id)) return
    requireValue(byId.has(id), 'Unknown task ' + id)
    requireValue(!visiting.has(id), 'Dependency cycle at ' + id)
    visiting.add(id)
    for (const dep of byId.get(id).dependsOn ?? []) check(dep)
    visiting.delete(id)
    seen.add(id)
  }
  byId.forEach((_, id) => check(id))
  const reserved = new Map(), done = new Set(verified)
  for (const id of verified) check(id)
  const conflict = paths => [...reserved].find(([,owned]) => paths.some(p => owned.some(q => overlap(p,q))))
  for (const id of active) {
    check(id)
    const paths = writes(byId.get(id))
    requireValue(!done.has(id) && !reserved.has(id) && !conflict(paths), 'Conflicting active ownership for ' + id)
    reserved.set(id, paths)
  }
  const dispatch = [], waiting = []
  for (const t of [...tasks].sort((a,b) => (b.priority ?? 0) - (a.priority ?? 0))) {
    if (done.has(t.id) || reserved.has(t.id)) continue
    const paths = writes(t)
    const deps = (t.dependsOn ?? []).filter(id => !done.has(id))
    const owner = conflict(paths)
    let reason
    if (dispatchAllowed === false || (mode != null && mode !== 'deliver')) reason = 'Plan only'
    else if (t.blocked) reason = String(t.blocked)
    else if (deps.length) reason = 'Requires ' + deps.join(', ')
    else if (owner) reason = 'Writes overlap ' + owner[0]
    else if (reserved.size >= Math.min(limit, hostLimit)) reason = 'Capacity'
    if (reason) waiting.push({id:t.id, reason})
    else {
      dispatch.push(t.id)
      reserved.set(t.id, paths)
    }
  }
  return {dispatch, active, waiting, verified}
}

export function streamCommand(args, input) {
  if (args.length !== 1 || args[0] !== 'next' || !input) throw new Error(streamHelp)
  return nextWave(input)
}

/**
 * Optional bridge for hosts with native worker handles. The host owns the event
 * queue, plan readback, verification and authority. The loop ends at review.
 */
export async function runStream(input, host) {
  const {tasks, verified = [], plan = input.artifact?.html_url, limit, mode} = input
  const required = ['readPlan','capacity','spawn','wait','close','verify']
  if (mode !== 'deliver' || input.dispatchAllowed !== true) return {status:'plan-only', tasks}
  if (!required.every(k => typeof host?.[k] === 'function')) return {status:'handoff', tasks}
  requireValue(typeof plan === 'string' && plan.trim(), 'Missing plan link')
  requireValue(!input.active?.length, 'Reconcile existing native owners before starting')
  const live = new Map(), done = new Set(verified), attempts = new Map(), failures = new Map()
  nextWave({tasks, limit, verified})
  const byId = new Map(tasks.map(t => [t.id, t]))
  const snapshot = (status, extra) => ({
    status, active:[...live.keys()], verified:[...done], failures:Object.fromEntries(failures), ...extra
  })
  // Each assignment can receive one verified, bounded correction.
  function fail(id, reason) {
    failures.set(id, reason || 'Missing evidence')
  }
  try {
    while (true) {
      const current = Array.from(byId.values(), t => ({
        ...t, blocked: t.blocked || (attempts.get(t.id) >= 2 && failures.get(t.id))
      }))
      const wave = nextWave({tasks:current, limit, hostLimit:await host.capacity(),
        active:[...live.keys()], verified:[...done]})
      const id = wave.dispatch[0]
      if (id) {
        if (await host.readPlan(plan, input.artifact ?? input.body) !== true) return snapshot('reconcile')
        const task = byId.get(id)
        attempts.set(id, (attempts.get(id) ?? 0) + 1)
        const handle = await host.spawn({...task, plan, correction:failures.get(id)})
        // Only a definitive refusal guarantees that the writes remain free.
        if (handle === false) fail(id, 'Launch declined')
        else {
          requireValue(handle != null && ![...live.values()].includes(handle), 'Unknown or duplicate handle for ' + id)
          live.set(id, handle)
        }
        continue
      }
      if (!live.size) return snapshot(done.size === tasks.length ? 'review' : 'blocked', {waiting:wave.waiting})
      const event = await host.wait(new Map(live))
      const owner = event.id
      requireValue(byId.has(owner), 'Unknown event owner ' + owner)
      if (event.type === 'priority') {
        byId.set(owner, {...byId.get(owner), priority:event.priority})
        continue
      }
      requireValue(live.has(owner) && event.handle === live.get(owner), 'Stale or unknown worker event')
      if (event.type === 'steer') {
        if (await host.steer?.(event.handle, event.message) !== true) return snapshot('reconcile', {event})
        continue
      }
      if (!['result','failed'].includes(event.type)) return snapshot('reconcile', {event})
      if (await host.close(event.handle) !== true) return snapshot('reconcile', {event})
      live.delete(owner)
      if (await host.readPlan(plan, input.artifact ?? input.body) !== true) return snapshot('reconcile', {event})
      if (event.type === 'result' && event.evidence &&
          await host.verify(byId.get(owner),event.evidence) === true) {
        done.add(owner)
        failures.delete(owner)
      } else fail(owner,event.reason || 'Recheck assignment and evidence')
    }
  } catch (error) {
    return snapshot('reconcile', {reason:error.message})
  }
}
