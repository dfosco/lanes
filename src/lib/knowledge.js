// Revisioned contextual opinions; not policy or architecture.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { getClipsDir, getRepoRoot } from './core.js';
import { appendJsonEvent, readJsonEvents, withRecordLock, assertExpectedRevision } from './journal.js';

export const DEFAULT_POLICY=Object.freeze({half_life_days:90,local_weight:0.8,stale_below:25,expired_below:10});
const fail=m=>{throw new Error(m)};
const obj=(x,n)=>x&&typeof x==='object'&&!Array.isArray(x)?x:fail(n+' must be an object');
const str=(x,n)=>typeof x==='string'&&x.trim()?x.trim():fail(n+' must be nonempty text');
const arr=(x,n,required=false)=>Array.isArray(x)&&(!required||x.length)?x:fail(n+' must be '+(required?'a nonempty':'an')+' array');
const strings=(x,n,required=false)=>[...new Set(arr(x,n,required).map(v=>str(v,n)))];
function evidence(x,n='evidence',required=true){
  return arr(x,n,required).map(e=>{
    obj(e,n);
    if(!['goal','task','lane','handoff','source','test','user','external'].includes(e.kind))fail('Unknown evidence kind');
    return {kind:e.kind,ref:str(e.ref,'evidence.ref'),observation:str(e.observation,'evidence.observation')};
  });
}
function scopeOf(s){
  obj(s,'scope');
  if(!['local','global','time'].includes(s.mode))fail('scope.mode must be local, global or time');
  const paths=strings(s.paths??[],'scope.paths',s.mode==='local');
  if(s.mode!=='local'&&paths.length)fail('Only local mode accepts paths');
  for(const p of paths)if(p.startsWith('/')||p.includes('\\')||p.split('/').some(v=>!v||v==='.'||v==='..')||/[\x00-\x1f]/.test(p))fail('Use literal repository-relative scope paths: '+p);
  return {mode:s.mode,paths,components:strings(s.components??[],'scope.components'),rationale:str(s.rationale,'scope.rationale')};
}
export function normalizeNugget(d){
  obj(d,'knowledge');
  if(!['heuristic','preference','pitfall','pattern','hypothesis','tradeoff'].includes(d.type))fail('Unknown knowledge type');
  if(!['low','moderate','high'].includes(d.confidence))fail('Unknown confidence');
  const c=obj(d.context,'context');
  return {title:str(d.title,'title'),type:d.type,opinion:str(d.opinion,'opinion'),
    context:{situation:str(c.situation,'context.situation'),intent:str(c.intent,'context.intent'),
      constraints:strings(c.constraints,'context.constraints',true),conditions:strings(c.conditions,'context.conditions',true),
      exceptions:strings(c.exceptions,'context.exceptions',true),outcome:str(c.outcome,'context.outcome')},
    rationale:str(d.rationale,'rationale'),confidence:d.confidence,confidence_rationale:str(d.confidence_rationale,'confidence_rationale'),
    scope:scopeOf(d.scope),evidence:evidence(d.evidence),counterevidence:evidence(d.counterevidence,'counterevidence',false),author:str(d.author,'author')};
}
export function policyOf(input={}){
  obj(input,'policy');const p={...DEFAULT_POLICY,...input};
  if(Object.keys(p).some(k=>!(k in DEFAULT_POLICY))||Object.values(p).some(v=>!Number.isFinite(v))||
    p.half_life_days<=0||p.local_weight<0||p.local_weight>1||p.expired_below<=0||p.stale_below<=p.expired_below||p.stale_below>50)fail('Invalid freshness policy');
  return p;
}
export function freshness({days,local=0,global=0,mode},config={}){
  const p=policyOf(config);
  if(!['local','global','time'].includes(mode)||[days,local,global].some(n=>!Number.isFinite(n)||n<0))fail('Invalid freshness inputs');
  const churn=mode==='time'?0:mode==='global'?global:p.local_weight*local+(1-p.local_weight)*global;
  const score=100*2**-(days/p.half_life_days+churn);
  return {score,rating:score>=80?'fresh':score>=50?'current':score>=p.stale_below?'aging':score>=p.expired_below?'stale':'expired',days,local,global,churn};
}
const git=(cwd,args)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:128*1024*1024,stdio:['ignore','pipe','pipe']});
export const worktree=(cwd=process.cwd())=>git(cwd,['rev-parse','--show-toplevel']).trim();
const dirty=cwd=>!!git(cwd,['status','--porcelain','--untracked-files=no']).trim();
// Tracked text source/config proxy; exclude docs, local state, common generated/vendor dirs and lockfiles.
const included=p=>!/(^|\/)(?:\.lanes|\.clips|node_modules|vendor|dist|build|coverage|\.agents|docs)(?:\/|$)/i.test(p)&&!/(?:\.(?:md|mdx|rst|lock)$|(?:^|\/)(?:package-lock|npm-shrinkwrap|pnpm-lock)\.(?:json|yaml)$)/i.test(p);
const nearby=(p,paths)=>paths.some(s=>p===s||p.startsWith(s+'/'));
export function baseline(cwd,scope,now=new Date()){
  scope=scopeOf(scope);const commit=git(cwd,['rev-parse','HEAD']).trim();
  if(dirty(cwd))fail('Reconcile tracked changes before setting a committed knowledge baseline');
  let output;
  try{output=git(cwd,['grep','-I','-c','-z','-e','^',commit,'--']);}catch(e){if(e.status!==1)throw e;output='';}
  let local_loc=0,global_loc=0;
  while(output.length){
    const nul=output.indexOf('\0'),end=output.indexOf('\n',nul+1);
    if(nul<0||end<0)fail('Malformed Git line inventory');
    const p=output.slice(0,nul).slice(commit.length+1),n=Number(output.slice(nul+1,end));
    if(!Number.isSafeInteger(n)||n<0)fail('Malformed line count');
    if(included(p)){global_loc+=n;if(nearby(p,scope.paths))local_loc+=n;}
    output=output.slice(end+1);
  }
  if(scope.mode==='local'&&!local_loc)fail('Local scope must match tracked text code at baseline');
  if(scope.mode!=='time'&&!global_loc)fail('No tracked source for churn baseline');
  return {commit,validated_at:now.toISOString(),local_loc,global_loc};
}
export function grossChurn(cwd,commit,paths,cache=new Map()){
  const head=git(cwd,['rev-parse','HEAD']).trim(),key=commit+':'+head;
  let changes=cache.get(key);
  if(!changes){
    // First-parent integration history counts a merge delta once, not its merged commits again.
    const history=git(cwd,['rev-list','--first-parent',head]).trim().split('\n'),index=history.indexOf(commit);
    if(index<0)fail('Baseline is not in current first-parent history');
    changes=new Map();
    for(let i=0;i<index;i++){
      for(const row of git(cwd,['diff','--numstat','-z','--no-renames',history[i+1],history[i],'--']).split('\0')){
        if(!row)continue;
        const a=row.indexOf('\t'),b=row.indexOf('\t',a+1),p=row.slice(b+1),add=row.slice(0,a),del=row.slice(a+1,b);
        if(add==='-'||del==='-'||!included(p))continue;
        const n=Number(add)+Number(del);
        if(a<0||b<0||!Number.isSafeInteger(n)||n<0)fail('Malformed numstat');
        changes.set(p,(changes.get(p)||0)+n);
      }
    }
    cache.set(key,changes);
  }
  let local=0,global=0;
  for(const [p,n] of changes){global+=n;if(nearby(p,paths))local+=n;}
  return {local,global};
}
export function evaluate(r,cwd,policy={},now=new Date(),cache=new Map()){
  try{
    const b=r.baseline,mode=r.scope.mode,days=Math.max(0,(now.getTime()-Date.parse(b.validated_at))/86400000);
    const c=mode==='time'?{local:0,global:0}:grossChurn(cwd,b.commit,r.scope.paths,cache);
    return {...freshness({days,mode,local:mode==='local'?c.local/b.local_loc:0,global:mode==='time'?0:c.global/b.global_loc},policy),
      local_lines:c.local,global_lines:c.global,tracked_worktree_dirty:dirty(cwd)};
  }catch(e){return {score:null,rating:'unknown',reason:e.message};}
}
export const knowledgeDirectory=()=>path.join(getClipsDir(getRepoRoot()),'knowledge');
function ordinary(p){if(fs.existsSync(p)&&fs.lstatSync(p).isSymbolicLink())fail('Knowledge state must not be a symlink');}
function stateFile(dir,id){
  if(typeof id!=='string'||!/^k-[a-f0-9-]{36}$/.test(id))fail('Invalid knowledge ID');
  ordinary(dir);const f=path.join(dir,id+'.jsonl');ordinary(f);return f;
}
function readRecord(dir,id){
  const events=readJsonEvents(stateFile(dir,id));if(!events.length)fail('Knowledge not found: '+id);
  let r;
  for(const e of events){
    if(e.event==='created')r={...e.record,id,status:'active',reactions:[],created_at:e.at};
    else if(e.event==='revised')r={...r,...e.record,reviewed_at:e.at,review_reason:e.reason,reviewed_reactions:r.reactions.length};
    else if(e.event==='reaction')r.reactions.push({...e.reaction,at:e.at});
    else if(e.event==='archived')r={...r,status:'archived',archived_at:e.at,archive_reason:e.reason};
    else fail('Unknown knowledge event');
  }
  return {...r,revision:events.length};
}
export function listKnowledge(dir=knowledgeDirectory()){
  ordinary(dir);if(!fs.existsSync(dir))return [];
  return fs.readdirSync(dir).filter(p=>/^k-[a-f0-9-]{36}\.jsonl$/.test(p)).sort().map(p=>readRecord(dir,p.slice(0,-6)));
}
export function createKnowledge(data,{dir=knowledgeDirectory(),cwd=worktree(),now=new Date()}={}){
  const r=normalizeNugget(data),id='k-'+randomUUID(),file=stateFile(dir,id),b=baseline(cwd,r.scope,now);
  withRecordLock(file,()=>appendJsonEvent(file,{event:'created',at:now.toISOString(),record:{...r,baseline:b}}));
  return readRecord(dir,id);
}
export function mutateKnowledge(id,action,d,{dir=knowledgeDirectory(),cwd=worktree(),now=new Date()}={}){
  obj(d,'mutation');const file=stateFile(dir,id);
  return withRecordLock(file,()=>{
    const r=readRecord(dir,id);
    if(!Number.isSafeInteger(d.expected_revision))fail('expected_revision is required');
    assertExpectedRevision(d.expected_revision,r.revision,id);
    if(r.status!=='active')fail('Archived knowledge is read-only');
    let e;
    if(action==='react'){
      if(!['support','challenge','qualify','inapplicable','revalidate'].includes(d.reaction))fail('Unknown reaction');
      e={event:'reaction',reaction:{type:d.reaction,actor:str(d.actor,'actor'),context:str(d.context,'reaction context'),rationale:str(d.rationale,'reaction rationale'),evidence:evidence(d.evidence)}};
    }else if(action==='archive')e={event:'archived',reason:str(d.reason,'archive reason'),actor:str(d.actor,'actor')};
    else if(action==='revise'){
      const n=normalizeNugget(d.record),old=new Set([...r.evidence,...r.counterevidence].map(e=>JSON.stringify(e)));
      if(![...n.evidence,...n.counterevidence].some(e=>!old.has(JSON.stringify(e))))fail('Substantive revalidation requires new attributable evidence');
      e={event:'revised',record:{...n,baseline:baseline(cwd,n.scope,now)},reason:str(d.reason,'review reason')};
    }else fail('Unknown mutation');
    appendJsonEvent(file,{...e,at:now.toISOString()});return readRecord(dir,id);
  });
}
export function knowledgeHistory(id,dir=knowledgeDirectory()){readRecord(dir,id);return readJsonEvents(stateFile(dir,id));}
export function readKnowledgePolicy(dir=knowledgeDirectory()){
  ordinary(dir);const p=path.join(dir,'policy.json');ordinary(p);return policyOf(fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):{});
}
export function recallKnowledge(records,query,{includeArchived=false,includeExpired=false}={}){
  const terms=[...new Set(String(query).toLowerCase().match(/[\p{L}\p{N}_-]+/gu)||[])];
  if(!terms.length)fail('Supply a problem or context for recall');
  return records.filter(r=>(includeArchived||r.status==='active')&&(includeExpired||r.freshness.rating!=='expired')).map(r=>{
    const context=JSON.stringify({context:r.context,scope:r.scope}).toLowerCase(),opinion=(r.title+' '+r.opinion+' '+r.rationale).toLowerCase();
    return {...r,relevance:terms.reduce((s,t)=>s+(context.includes(t)?3:0)+(opinion.includes(t)?1:0),0)};
  }).filter(r=>r.relevance>0).sort((a,b)=>b.relevance-a.relevance||(b.freshness.score??-1)-(a.freshness.score??-1)||a.id.localeCompare(b.id));
}
export const gcCandidates=records=>records.filter(r=>r.status==='active'&&(['stale','expired','unknown'].includes(r.freshness.rating)||r.reactions.slice(r.reviewed_reactions??0).some(x=>['challenge','qualify'].includes(x.type))));
