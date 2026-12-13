// Independent factual discovery, historical worklists, instruction audits and offers.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { getClipsDir,getRepoRoot,readGoalWithTasks,formatRef } from '../lib/core.js';
import { discoverGoals } from '../lib/goal-discovery.js';
import { listLanes } from '../lib/lanes.js';
import { listComponents } from '../lib/components.js';
import { withRecordLock,appendJsonEvent,readJsonEvents } from '../lib/journal.js';
import { readJsonInput } from '../lib/json-input.js';
import { worktree } from '../lib/knowledge.js';
import { cadenceOffer,cadencePolicy,changeSchedule,offerResponse,isInstructionPath,instructionReceipt,STREAMS } from '../lib/curator-cadence.js';
const print=x=>console.log(JSON.stringify(x,null,2));

function state(name='checkpoints.jsonl'){
  const dir=path.join(getClipsDir(getRepoRoot()),'curator'),file=path.join(dir,name);
  for(const p of [dir,file]){
    try{if(fs.lstatSync(p).isSymbolicLink())throw new Error('Curator state must not be a symlink');}
    catch(e){if(e.code!=='ENOENT')throw e;}
  }
  return file;
}
function snapshot(){
  const goals=discoverGoals().map(({goalId,username})=>{
    const g=readGoalWithTasks(goalId,username);
    return g&&{ref:formatRef({goalId,username}),revision:g.revision,status:g.status,title:g.title,acceptance:!!g.acceptance};
  }).filter(Boolean);
  const lanes=listLanes().map(l=>({ref:'#'+l.lane_id,revision:l.revision,status:l.status,title:l.title}));
  return [...goals,...lanes].filter(x=>['closed','not_planned','duplicate'].includes(x.status)||x.acceptance);
}
function source(){
  const cwd=worktree(),git=args=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:64*1024*1024});
  return {commit:git(['rev-parse','HEAD']).trim(),tracked_paths:git(['ls-files','-z']).split('\0').filter(Boolean),dirty:!!git(['status','--porcelain','--untracked-files=no']).trim()};
}
function changesBetween(previous,current){
  if(!previous)return null;
  try {
    const cwd=worktree();
    execFileSync('git',['merge-base','--is-ancestor',previous,current],{cwd,stdio:'ignore'});
    return execFileSync('git',['diff','--name-only','--no-renames','-z',previous,current,'--'],{cwd,encoding:'utf8',maxBuffer:64*1024*1024}).split('\0').filter(Boolean);
  } catch { return null; }
}
function plan(events,all=false){
  const s=source(),records=snapshot();
  const pending=stream=>{
    const prior=new Set(events.filter(e=>e.stream===stream).flatMap(e=>e.records.map(r=>r.ref+'#r'+r.revision)));
    return records.filter(r=>all||!prior.has(r.ref+'#r'+r.revision));
  };
  const last=events.filter(e=>e.stream==='architecture').at(-1);
  const lastInstructions=events.filter(e=>e.stream==='instructions').at(-1);
  const instructionChanges=changesBetween(lastInstructions?.commit,s.commit);
  const instructionRecords=pending('instructions');
  return {
    knowledge:pending('knowledge'),
    architecture:{commit:s.commit,dirty:s.dirty,last_verified_commit:last?.commit??null,changed_paths:changesBetween(last?.commit,s.commit),refresh_needed:all||s.dirty||s.commit!==last?.commit},
    instructions:{commit:s.commit,last_reviewed_commit:lastInstructions?.commit??null,
      paths:s.tracked_paths.filter(isInstructionPath),changed_paths:instructionChanges?.filter(isInstructionPath)??null,
      records:instructionRecords,refresh_needed:all||s.dirty||instructionChanges===null||instructionChanges.some(isInstructionPath)||instructionRecords.length>0}
  };
}
function policy(){
  const file=state('policy.json');
  return cadencePolicy(fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{});
}
function setSchedule(args){
  const file=state('policy.json');
  return withRecordLock(file,()=>{
    const next=changeSchedule(policy(),args);
    const tmp=file+'.'+randomUUID()+'.tmp';
    try{
      fs.writeFileSync(tmp,JSON.stringify(next,null,2)+'\n',{flag:'wx',mode:0o600});
      fs.renameSync(tmp,file);
    }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
    return next;
  });
}
export function runArchitectureCommand(args){
  if(!args.length||args[0]==='--help'){console.log('Usage: lanes architecture discover [component or path]');return;}
  if(args[0]!=='discover')throw new Error('Unknown architecture command');
  const q=args.slice(1).join(' ').toLowerCase(),s=source();
  print({...s,tracked_paths:s.tracked_paths.filter(p=>!q||p.toLowerCase().includes(q)),components:listComponents().filter(c=>!q||JSON.stringify(c).toLowerCase().includes(q))});
}
export function runCuratorCommand(args){
  if(!args.length||args[0]==='--help'){
    console.log('Usage: lanes curator plan [--all] | due <start|goal-accepted|lane-closed|idle|scheduled> | offer <point> | respond <json> | offers | policy | schedule [nightly|weekly] [--day monday] [--hour 2] [--time-zone Europe/Amsterdam] | checkpoint <json> | history');return;
  }
  const file=state(),events=readJsonEvents(file),action=args[0];
  if(action==='history'&&args.length===1)return print(events);
  if(action==='plan'&&(args.length===1||args.length===2&&args[1]==='--all'))return print(plan(events,args.includes('--all')));
  if(action==='policy'&&args.length===1)return print(policy());
  if(action==='schedule')return print(args.length===1?policy():setSchedule(args.slice(1)));
  if(action==='offers'&&args.length===1)return print(readJsonEvents(state('offers.jsonl')));
  if(['due','offer'].includes(action)&&args.length===2){
    const offersFile=state('offers.jsonl'),compute=()=>cadenceOffer({point:args[1],plan:plan(readJsonEvents(file)),checkpoints:readJsonEvents(file),offers:readJsonEvents(offersFile),policy:policy()});
    if(action==='due')return print(compute());
    return withRecordLock(offersFile,()=>{
      const result=compute();
      if(result.offer)appendJsonEvent(offersFile,{offer_id:result.offer_id,point:result.point,decision:'offered',at:new Date().toISOString(),reasons:result.reasons});
      return print(result);
    });
  }
  if(action==='respond'){
    const d=readJsonInput(args.slice(1)),offersFile=state('offers.jsonl');
    return withRecordLock(offersFile,()=>{
      const event={...offerResponse(d,readJsonEvents(offersFile)),at:new Date().toISOString()};
      appendJsonEvent(offersFile,event);return print(event);
    });
  }
  if(action==='checkpoint'){
    const d=readJsonInput(args.slice(1)),s=source();
    if(!d||!STREAMS.includes(d.stream)||typeof d.summary!=='string'||!d.summary.trim())throw new Error('stream and summary are required');
    if(d.commit!==s.commit||s.dirty)throw new Error('Checkpoint must identify the current clean commit');
    const records=d.records??[];if(!Array.isArray(records))throw new Error('records must be an array');
    const known=new Set(snapshot().map(r=>r.ref+'#r'+r.revision));
    if(records.some(r=>!r||!known.has(r.ref+'#r'+r.revision)))throw new Error('Unknown or changed completed record revision');
    if(d.stream==='architecture'&&records.length)throw new Error('Architecture checkpoints do not consume history');
    let receipt={};
    if(d.stream==='instructions'){
      if(typeof d.base_commit!=='string'||!/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(d.base_commit))throw new Error('Instruction checkpoint requires an exact base_commit');
      const changed=changesBetween(d.base_commit,s.commit);
      if(changed===null)throw new Error('Instruction baseline must be an ancestor of the current commit');
      receipt={base_commit:d.base_commit,...instructionReceipt(d,changed)};
    }
    const event={stream:d.stream,commit:s.commit,summary:d.summary,records:records.map(r=>({ref:r.ref,revision:r.revision})),...receipt,at:new Date().toISOString()};
    withRecordLock(file,()=>appendJsonEvent(file,event));return print(event);
  }
  throw new Error('Invalid curator command');
}
