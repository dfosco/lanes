// Read-only cadence calculations and explicit offer decisions. No scheduler or model launch.
import { createHash } from 'node:crypto';

export const POINTS = ['start','goal-accepted','lane-closed','idle','scheduled','nightly','weekly'];
const DAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
export const STREAMS = ['architecture','knowledge','instructions'];
const isText = value => typeof value === 'string' && value.trim().length > 0;
const fail = message => { throw new Error(message); };

export function cadencePolicy(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Invalid Curator cadence policy');
  const defaults = { goal_batch: 3, frequency: 'nightly', weekly_day: 'monday', nightly_hour: 2, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' };
  if (Object.keys(value).some(key => !(key in defaults))) fail('Unknown Curator cadence policy field');
  const p = { ...defaults, ...value };
  if (!Number.isSafeInteger(p.goal_batch) || p.goal_batch < 1 ||
      !Number.isSafeInteger(p.nightly_hour) || p.nightly_hour < 0 || p.nightly_hour > 23 ||
      !['nightly','weekly'].includes(p.frequency) || !DAYS.includes(p.weekly_day) ||
      !isText(p.time_zone)) fail('Invalid Curator cadence policy');
  try { new Intl.DateTimeFormat('en-CA', { timeZone: p.time_zone }).format(new Date()); }
  catch { fail('Invalid Curator time zone'); }
  return p;
}

// A nightly window starts at the configured local hour; use calendar arithmetic
// rather than subtracting 24 hours across daylight saving transitions.
export function nightKey(now, policy = {}) {
  const p = cadencePolicy(policy);
  const fields = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone:p.time_zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'
  }).formatToParts(now).map(part => [part.type,part.value]));
  const date = new Date(Date.UTC(+fields.year,+fields.month-1,+fields.day));
  if (+fields.hour < p.nightly_hour) date.setUTCDate(date.getUTCDate()-1);
  return date.toISOString().slice(0,10);
}

export function scheduleWindow(now, policy = {}) {
  const p = cadencePolicy(policy);
  const day = nightKey(now,p);
  if (p.frequency === 'nightly') return day;
  const date = new Date(day+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()-(date.getUTCDay()-DAYS.indexOf(p.weekly_day)+7)%7);
  return date.toISOString().slice(0,10);
}

export function changeSchedule(current, args) {
  const [frequency,...options] = args;
  if (!['nightly','weekly'].includes(frequency)) fail('Schedule must be nightly or weekly');
  const changes = {frequency};
  const seen = new Set();
  for(let i=0;i<options.length;i+=2){
    const flag=options[i], value=options[i+1];
    if (!['--day','--hour','--time-zone'].includes(flag) || !isText(value) || seen.has(flag)) fail('Invalid or repeated schedule option: '+flag);
    seen.add(flag);
    if(flag==='--day'){
      if(frequency!=='weekly') fail('--day requires weekly scheduling');
      changes.weekly_day=value.toLowerCase();
    } else if(flag==='--hour'){
      if(!/^\d{1,2}$/.test(value)) fail('--hour must be an integer from 0 to 23');
      changes.nightly_hour=Number(value);
    } else changes.time_zone=value;
  }
  return cadencePolicy({...current,...changes});
}

const recordKey = record => record.ref + '#r' + record.revision;
export function cadenceOffer({ point, plan, checkpoints = [], offers = [], policy = {}, now = new Date() }) {
  if (!POINTS.includes(point)) fail('Unknown Curator trigger point: ' + point);
  const p = cadencePolicy(policy);
  const pending = new Map([...plan.knowledge,...plan.instructions.records].map(r=>[recordKey(r),r]));
  const refs = [...pending.keys()].sort();
  const goals = [...pending.values()].filter(r=>/(?:^|#)g\d+$/i.test(r.ref)).length;
  const lanes = [...pending.values()].filter(r=>/^#l\d+$/i.test(r.ref)).length;
  const nightly = nightKey(now,p);
  const window = scheduleWindow(now,p);
  const periodic = ['scheduled','nightly','weekly'].includes(point);
  const allReviewed = STREAMS.every(stream => {
    const last = checkpoints.filter(e=>e.stream===stream).at(-1);
    return last && scheduleWindow(new Date(last.at),p)===window;
  });
  const first = STREAMS.some(stream=>!checkpoints.some(e=>e.stream===stream));
  const pendingWork = refs.length>0 || plan.architecture.refresh_needed || plan.instructions.refresh_needed;
  const reasons = [];
  if(point==='start' && first && pendingWork) reasons.push('Initial or incomplete curation baseline');
  if(point==='goal-accepted' && goals>=p.goal_batch) reasons.push(goals+' completed Goal revisions ready for batch curation');
  if(point==='lane-closed' && lanes>0) reasons.push(lanes+' completed Lane revisions ready for curation');
  if(point==='idle' && pendingWork) reasons.push('Pending curation before planned idle or session shutdown');
  if(periodic && !allReviewed) reasons.push((p.frequency==='weekly'?'Weekly':'Nightly')+' review window: consolidate history, review freshness and audit instructions');
  // One nightly offer per window. For delivery-boundary offers, deduplicate
  // the same work across startup, Goal, Lane and idle trigger points.
  const key = periodic ? JSON.stringify({frequency:p.frequency,window,hour:p.nightly_hour,zone:p.time_zone,day:p.frequency==='weekly'?p.weekly_day:null}) : 'backlog:'+JSON.stringify({refs,commit:plan.architecture.commit,
    architecture:plan.architecture.refresh_needed,instructions:plan.instructions.refresh_needed});
  const offer_id = createHash('sha256').update(key).digest('hex').slice(0,24);
  const previous = offers.filter(e=>e.offer_id===offer_id).at(-1);
  const blocked = plan.architecture.dirty ? 'Tracked changes are in progress; wait for a safe clean checkpoint' : null;
  return {point,offer_id,offer:reasons.length>0&&!previous&&!blocked,reasons,
    pending_goals:goals,pending_lanes:lanes,nightly_window:nightly,schedule_window:window,frequency:p.frequency,
    previous_decision:previous?.decision??null,blocked,policy:p,
    streams:[...STREAMS],scheduler_managed_by_cli:false};
}

export function offerResponse(data, events) {
  if (!data || !isText(data.offer_id) || !['accepted','declined','deferred'].includes(data.decision) ||
      !isText(data.actor) || !isText(data.reason)) fail('offer_id, decision, actor and reason are required');
  const last = events.filter(e=>e.offer_id===data.offer_id).at(-1);
  if (!last || last.decision!=='offered') fail('No unanswered Curator offer with this ID');
  return {offer_id:last.offer_id,point:last.point,decision:data.decision,actor:data.actor.trim(),reason:data.reason.trim()};
}

// Restrict the audit worklist to recognized project-owned instruction locations.
// This is metadata validation, not a filesystem permission boundary.
export function isInstructionPath(p) {
  return typeof p==='string' && !p.startsWith('/') &&
    !p.split('/').some(s=>!s||s==='.'||s==='..') && !p.includes('\\') &&
    !/(^|\/)(?:node_modules|vendor|dist|build|\.lanes|\.clips)(?:\/|$)/i.test(p) &&
    (/(^|\/)(?:AGENTS|CLAUDE|GEMINI)\.md$/i.test(p) ||
     /^(?:\.agents|\.claude|\.github)\/(?:skills|instructions)\/.+\.md$/i.test(p) ||
     /^\.github\/copilot-instructions\.md$/i.test(p) ||
     /^\.cursor\/rules\/.+\.(?:md|mdc)$/i.test(p));
}

export function instructionReceipt(data, changedPaths) {
  if (!isText(data.authorization) || !Array.isArray(data.changes)) fail('Instruction checkpoint requires authorization and changes');
  const expected = new Set(changedPaths.filter(isInstructionPath));
  const seen = new Set();
  const changes = data.changes.map(change=>{
    if (!change || !isInstructionPath(change.path) || !expected.has(change.path) || seen.has(change.path) ||
        !isText(change.rationale) || !Array.isArray(change.evidence) || !change.evidence.length ||
        !change.evidence.every(isText) || !Array.isArray(change.validation) || !change.validation.length ||
        !change.validation.every(isText)) fail('Each instruction change requires a unique changed path, rationale, evidence and validation');
    seen.add(change.path);
    return {path:change.path,rationale:change.rationale.trim(),evidence:change.evidence.map(s=>s.trim()),validation:change.validation.map(s=>s.trim())};
  });
  if (seen.size!==expected.size) fail('Instruction receipt must account for every changed instruction path in the supplied commit range');
  return {authorization:data.authorization.trim(),changes};
}
