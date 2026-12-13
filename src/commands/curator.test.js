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
