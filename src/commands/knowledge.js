import { readJsonInput } from '../lib/json-input.js';
import { createKnowledge,mutateKnowledge,listKnowledge,knowledgeHistory,readKnowledgePolicy,evaluate,recallKnowledge,gcCandidates,worktree } from '../lib/knowledge.js';
const print=x=>console.log(JSON.stringify(x,null,2));
export function runKnowledgeCommand(args){
  const [action,...rest]=args;
  if(!action||action==='--help'||action==='-h'){console.log('Usage: lanes knowledge add <json> | list | show <id> | history <id> | recall <context> [--all] | react <id> <json> | revise <id> <json> | archive <id> <json> | gc | policy');return;}
  if(action==='add')return print(createKnowledge(readJsonInput(rest)));
  if(['react','revise','archive'].includes(action))return print(mutateKnowledge(rest[0],action,readJsonInput(rest.slice(1))));
  if(action==='history'&&rest.length===1)return print(knowledgeHistory(rest[0]));
  const policy=readKnowledgePolicy();if(action==='policy'&&!rest.length)return print(policy);
  const cwd=worktree(),cache=new Map(),now=new Date(),records=listKnowledge().map(r=>({...r,freshness:evaluate(r,cwd,policy,now,cache)}));
  if(action==='list'&&!rest.length)return print(records.filter(r=>r.status==='active'));
  if(action==='show'&&rest.length===1){const r=records.find(r=>r.id===rest[0]);if(!r)throw new Error('Knowledge not found');return print(r);}
  if(action==='recall'){const all=rest.includes('--all');return print(recallKnowledge(records,rest.filter(x=>x!=='--all').join(' '),{includeArchived:all,includeExpired:all}));}
  if(action==='gc'&&!rest.length)return print(gcCandidates(records));
  throw new Error('Invalid knowledge command; see lanes knowledge --help');
}
