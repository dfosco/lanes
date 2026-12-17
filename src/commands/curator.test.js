import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {describe,it,expect} from 'vitest';
const cli=path.resolve('src/cli.js');
describe('curator CLI',()=>{
  it('keeps independent checkpoints, notices revised history and reports source changes',()=>{
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'lanes-curator-'));
    const env={...process.env,HOME:path.join(cwd,'home'),LANES_HOME:path.join(cwd,'home','.lanes'),CLIPS_SWITCH_INIT:'1',LANES_SWITCH_INIT:'1'};
    const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',env}).trim();
    const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',env}));
    const cp=(data)=>run('curator','checkpoint',JSON.stringify(data));
    try{
      fs.mkdirSync(env.HOME);
      git('init','-q');git('config','user.name','Test');git('config','user.email','test@example.org');
      fs.writeFileSync(path.join(cwd,'app.js'),'export const x=1;\n');git('add','app.js');git('commit','-qm','Initial');
      fs.mkdirSync(path.join(cwd,'.lanes','db'),{recursive:true});
      fs.writeFileSync(path.join(cwd,'.lanes','lanes.config.json'),'{"collaboration":false}\n');
      run('component','create','{"title":"App","responsibility":"Expose x","source_refs":["app.js"]}');
      run('goal','create','{"title":"Deliver an outcome","behavior":"Given app, when run, then x exists"}');
      run('goal','status','g1','closed');
      run('lane','create','{"title":"Historical workstream"}');
      run('lane','close','l1',JSON.stringify({summary:'Reviewed',decision_log:'No decisions',system_overview:'App',product_goals_achieved:[]}));
      const commit=git('rev-parse','HEAD');
      const initial=run('curator','plan');
      expect(initial.knowledge.map(r=>r.ref)).toEqual(expect.arrayContaining(['#g001','#l001']));
      expect(initial.architecture.refresh_needed).toBe(true);
      expect(run('architecture','discover','app').components).toHaveLength(1);
      expect(run('architecture','discover','app').tracked_paths).toEqual(['app.js']);
      cp({stream:'architecture',commit,summary:'Source verified',records:[]});
      expect(run('curator','plan').architecture.refresh_needed).toBe(false);
      expect(run('curator','plan').knowledge).toEqual(initial.knowledge);
      cp({stream:'knowledge',commit,summary:'Reviewed historical evidence',records:initial.knowledge});
      expect(run('curator','plan').knowledge).toEqual([]);
      expect(run('curator','plan','--all').knowledge).toEqual(initial.knowledge);
      run('goal','update','g1','{"record":"Additional observation"}');
      expect(run('curator','plan').knowledge.map(r=>r.ref)).toEqual(['#g001']);
      fs.writeFileSync(path.join(cwd,'app.js'),'export const x=2;\n');
      const bad=spawnSync(process.execPath,[cli,'curator','checkpoint',JSON.stringify({stream:'architecture',commit,summary:'Wrong candidate'})],{cwd,encoding:'utf8',env});
      expect(bad.status).toBe(1);
      git('add','app.js');git('commit','-qm','Change x');
      expect(run('curator','plan').architecture).toMatchObject({refresh_needed:true,changed_paths:['app.js']});
      expect(run('curator','history')).toHaveLength(2);
    }finally{fs.rmSync(cwd,{recursive:true,force:true});}
  });
});

describe('Curator offers and instruction receipts',()=>{
  it('records an offer once and verifies an independent committed instruction rewrite',()=>{
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'lanes-curator-offers-'));
    const env={...process.env,HOME:path.join(cwd,'home'),LANES_HOME:path.join(cwd,'home','.lanes'),CLIPS_SWITCH_INIT:'1',LANES_SWITCH_INIT:'1'};
    const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',env}).trim();
    const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',env}));
    const cp=data=>run('curator','checkpoint',JSON.stringify(data));
    try{
      fs.mkdirSync(env.HOME);
      git('init','-q');git('config','user.name','Test');git('config','user.email','test@example.org');
      fs.writeFileSync(path.join(cwd,'AGENTS.md'),'Use obsolete command.\n');
      git('add','AGENTS.md');git('commit','-qm','Initial instructions');
      const base=git('rev-parse','HEAD');
      fs.mkdirSync(path.join(cwd,'.lanes','db'),{recursive:true});
      fs.writeFileSync(path.join(cwd,'.lanes','lanes.config.json'),'{"collaboration":false}\n');
      run('goal','create','{"title":"Improve guidance"}');run('goal','status','g1','closed');
      expect(run('curator','schedule','weekly','--day','friday','--hour','4','--time-zone','Europe/Amsterdam')).toMatchObject({frequency:'weekly',weekly_day:'friday',nightly_hour:4,time_zone:'Europe/Amsterdam'});
      expect(run('curator','schedule')).toMatchObject({frequency:'weekly'});
      expect(run('curator','due','scheduled').frequency).toBe('weekly');
      expect(run('curator','schedule','nightly')).toMatchObject({frequency:'nightly',nightly_hour:4});
      const p=run('curator','plan');expect(p.instructions.paths).toEqual(['AGENTS.md']);
      expect(p.instructions.records).toEqual(p.knowledge);
      const preview=run('curator','due','lane-closed');expect(preview.offer).toBe(false);
      expect(run('curator','due','start').offer).toBe(true);
      expect(run('curator','offers')).toEqual([]);
      const offer=run('curator','offer','start');expect(offer.offer).toBe(true);
      expect(run('curator','offer','idle').offer).toBe(false);
      run('curator','respond',JSON.stringify({offer_id:offer.offer_id,decision:'accepted',actor:'user',reason:'Approved local edits and commit'}));
      expect(run('curator','offers').map(x=>x.decision)).toEqual(['offered','accepted']);
      cp({stream:'knowledge',commit:base,summary:'Reviewed history',records:p.knowledge});
      expect(run('curator','plan').instructions.records).toEqual(p.knowledge);
      fs.writeFileSync(path.join(cwd,'AGENTS.md'),'Use current command.\n');
      git('add','AGENTS.md');git('commit','-qm','Correct instructions');
      const commit=git('rev-parse','HEAD');
      const data={stream:'instructions',commit,base_commit:base,summary:'Correct obsolete guidance',records:p.instructions.records,authorization:'User approved local instruction edits and commit',changes:[]};
      const bad=spawnSync(process.execPath,[cli,'curator','checkpoint',JSON.stringify(data)],{cwd,encoding:'utf8',env});
      expect(bad.status).toBe(1);expect(bad.stderr).toContain('every changed instruction');
      data.changes=[{path:'AGENTS.md',rationale:'Use current command',evidence:['#g001#r2'],validation:['Checked current help']}];
      expect(cp(data)).toMatchObject({stream:'instructions',base_commit:base,changes:data.changes});
      cp({stream:'architecture',commit,summary:'Verified final source',records:[]});
      expect(run('curator','plan').instructions).toMatchObject({refresh_needed:false,records:[],changed_paths:[]});
      expect(run('curator','due','nightly').offer).toBe(false);
      expect(run('curator','history').map(x=>x.stream)).toEqual(['knowledge','instructions','architecture']);
    }finally{fs.rmSync(cwd,{recursive:true,force:true});}
  });
});
