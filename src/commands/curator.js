// Independent factual discovery and historical worklists. Agents perform interpretation.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { getClipsDir,getRepoRoot,readGoalWithTasks,formatRef } from '../lib/core.js';
import { discoverGoals } from '../lib/goal-discovery.js';
import { listLanes } from '../lib/lanes.js';
import { listComponents } from '../lib/components.js';
import { withRecordLock,appendJsonEvent,readJsonEvents } from '../lib/journal.js';
import { readJsonInput } from '../lib/json-input.js';
import { worktree } from '../lib/knowledge.js';
const print=x=>console.log(JSON.stringify(x,null,2));
function state(){
  const dir=path.join(getClipsDir(getRepoRoot()),'curator'),file=path.join(dir,'checkpoints.jsonl');
  for(const p of [dir,file])if(fs.existsSync(p)&&fs.lstatSync(p).isSymbolicLink())throw new Error('Curator state must not be a symlink');
  return file;
}
function snapshot(){
  const goals=discoverGoals().map(({goalId,username})=>{
    const g=readGoalWithTasks(goalId,username);
    return g&&{ref:formatRef({goalId,username}),revision:g.revision,status:g.status,title:g.title,acceptance:!!g.acceptance};
  }).filter(Boolean);
  const lanes=listLanes().map(l=>({ref:l.ref||'#'+l.lane_id,revision:l.revision,status:l.status,title:l.title}));
  return [...goals,...lanes].filter(x=>['closed','not_planned','duplicate'].includes(x.status)||x.acceptance);
}
function source(){
  const cwd=worktree(),git=args=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:64*1024*1024});
  return {commit:git(['rev-parse','HEAD']).trim(),tracked_paths:git(['ls-files','-z']).split('\0').filter(Boolean),dirty:!!git(['status','--porcelain','--untracked-files=no']).trim()};
}
function architectureChanges(previous,current){
  if(!previous)return null;
  try {
    const cwd=worktree();
    execFileSync('git',['merge-base','--is-ancestor',previous,current],{cwd,stdio:'ignore'});
    return execFileSync('git',['diff','--name-only','-z',previous,current,'--'],{cwd,encoding:'utf8',maxBuffer:64*1024*1024}).split('\0').filter(Boolean);
  } catch { return null; }
}
export function runArchitectureCommand(args){
  if(!args.length||args[0]==='--help'){console.log('Usage: lanes architecture discover [component or path]');return;}
  if(args[0]!=='discover')throw new Error('Unknown architecture command');
  const q=args.slice(1).join(' ').toLowerCase(),s=source();
  print({...s,tracked_paths:s.tracked_paths.filter(p=>!q||p.toLowerCase().includes(q)),components:listComponents().filter(c=>!q||JSON.stringify(c).toLowerCase().includes(q))});
}
export function runCuratorCommand(args){
  if(!args.length||args[0]==='--help'){console.log('Usage: lanes curator plan [--all] | checkpoint <json> | history');return;}
  const file=state(),events=readJsonEvents(file);
  if(args[0]==='history'&&args.length===1)return print(events);
  if(args[0]==='plan'&&(args.length===1||args.length===2&&args[1]==='--all')){
    const prior=new Set(events.filter(e=>e.stream==='knowledge').flatMap(e=>e.records.map(r=>r.ref+'#r'+r.revision))),s=source(),last=events.filter(e=>e.stream==='architecture').at(-1);
    return print({knowledge:snapshot().filter(r=>args.includes('--all')||!prior.has(r.ref+'#r'+r.revision)),architecture:{commit:s.commit,dirty:s.dirty,last_verified_commit:last?.commit??null,changed_paths:architectureChanges(last?.commit,s.commit),refresh_needed:args.includes('--all')||s.dirty||s.commit!==last?.commit}});
  }
  if(args[0]==='checkpoint'){
    const d=readJsonInput(args.slice(1)),s=source();
    if(!d||!['architecture','knowledge'].includes(d.stream)||typeof d.summary!=='string'||!d.summary.trim())throw new Error('stream and summary are required');
    if(d.commit!==s.commit||s.dirty)throw new Error('Checkpoint must identify the current clean commit');
    const records=d.records??[];if(!Array.isArray(records))throw new Error('records must be an array');
    const known=new Set(snapshot().map(r=>r.ref+'#r'+r.revision));
    if(records.some(r=>!r||!known.has(r.ref+'#r'+r.revision)))throw new Error('Unknown or changed completed record revision');
    if(d.stream==='architecture'&&records.length)throw new Error('Architecture checkpoints do not consume history');
    const event={stream:d.stream,commit:s.commit,summary:d.summary,records:records.map(r=>({ref:r.ref,revision:r.revision})),at:new Date().toISOString()};
    withRecordLock(file,()=>appendJsonEvent(file,event));return print(event);
  }
  throw new Error('Invalid curator command');
}
