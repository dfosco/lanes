import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {freshness,normalizeNugget,createKnowledge,mutateKnowledge,evaluate,recallKnowledge,gcCandidates,knowledgeHistory,listKnowledge} from './knowledge.js';
const nugget=()=>({title:'Recover subscriptions',type:'heuristic',opinion:'Prefer reconstruction',context:{situation:'Stateful IPC after crash',intent:'Recover',constraints:['No state loss'],conditions:['Ephemeral subscriptions'],exceptions:['Stateless clients'],outcome:'Reconnect failed'},rationale:'Explicit ownership',confidence:'moderate',confidence_rationale:'One failure',scope:{mode:'local',paths:['local.js'],components:[],rationale:'Local code'},evidence:[{kind:'user',ref:'interview 1',observation:'Reconnect failed'}],counterevidence:[],author:'test'});
describe('knowledge',()=>{
  it('uses normalized local/global churn and temporal half-life',()=>{
    expect(freshness({days:90,mode:'local'}).score).toBe(50);
    expect(freshness({days:0,local:1,global:1,mode:'local'}).score).toBe(50);
    expect(freshness({days:0,local:1,mode:'local'}).score).toBeLessThan(freshness({days:0,global:1,mode:'local'}).score);
    expect(freshness({days:0,global:1,mode:'time'}).score).toBe(100);
    expect(freshness({days:0,global:1,mode:'global'}).score).toBe(50);
  });
  it('requires context and provenance',()=>{
    const n=nugget();delete n.context.intent;expect(()=>normalizeNugget(n)).toThrow('context.intent');
    const m=nugget();m.evidence=[];expect(()=>normalizeNugget(m)).toThrow('evidence');
  });
  it('counts cumulative gross changes, preserves reactions/history, gates revalidation',()=>{
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'lanes-knowledge-')),dir=path.join(cwd,'.lanes','knowledge');
    const git=(...args)=>execFileSync('git',args,{cwd,stdio:'ignore'}),commit=()=>{git('add','local.js','other.js');git('commit','-qm','change');};
    try{
      git('init','-q');git('config','user.name','Test');git('config','user.email','test@example.org');
      fs.writeFileSync(path.join(cwd,'local.js'),'a\nb\n');fs.writeFileSync(path.join(cwd,'other.js'),'c\nd\n');commit();
      const now=new Date('2026-01-01T00:00:00Z'),r=createKnowledge(nugget(),{cwd,dir,now});
      expect(r.baseline.local_loc).toBe(2);expect(r.baseline.global_loc).toBe(4);
      expect(listKnowledge(dir)).toHaveLength(1);
      fs.writeFileSync(path.join(cwd,'local.js'),'a\nx\n');commit();fs.writeFileSync(path.join(cwd,'local.js'),'a\nb\n');commit();
      const f=evaluate(r,cwd,{},now);expect(f.local_lines).toBe(4);expect(f.global_lines).toBe(4);expect(f.score).toBeCloseTo(100*2**-1.8);
      const e=[{kind:'test',ref:'test2',observation:'Contradictory behavior'}];
      const reacted=mutateKnowledge(r.id,'react',{expected_revision:1,reaction:'challenge',actor:'worker',context:'Different IPC',rationale:'Counterexample',evidence:e},{dir,cwd,now});
      expect(reacted.baseline).toEqual(r.baseline);expect(gcCandidates([{...reacted,freshness:f}])).toHaveLength(1);
      expect(recallKnowledge([{...reacted,freshness:f}],'stateful IPC')).toHaveLength(1);
      expect(()=>mutateKnowledge(r.id,'revise',{expected_revision:2,record:nugget(),reason:'Agree'},{dir,cwd,now})).toThrow('new attributable evidence');
      const revised=mutateKnowledge(r.id,'revise',{expected_revision:2,record:{...nugget(),counterevidence:e},reason:'Retested'},{dir,cwd,now});
      expect(revised.revision).toBe(3);expect(evaluate(revised,cwd,{},now).score).toBe(100);
      expect(()=>mutateKnowledge(r.id,'archive',{expected_revision:2,actor:'curator',reason:'Old'},{dir,cwd,now})).toThrow('Revision conflict');
      const archived=mutateKnowledge(r.id,'archive',{expected_revision:3,actor:'curator',reason:'Superseded'},{dir,cwd,now});
      expect(recallKnowledge([{...archived,freshness:f}],'IPC')).toHaveLength(0);
      expect(recallKnowledge([{...archived,freshness:f}],'IPC',{includeArchived:true})).toHaveLength(1);
      expect(knowledgeHistory(r.id,dir)).toHaveLength(4);
    }finally{fs.rmSync(cwd,{recursive:true,force:true});}
  });
});
