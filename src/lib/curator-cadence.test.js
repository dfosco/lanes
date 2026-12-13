import {describe,it,expect} from 'vitest';
import {cadenceOffer,cadencePolicy,nightKey,offerResponse,instructionReceipt,isInstructionPath} from './curator-cadence.js';
const now=new Date('2026-03-29T01:30:00Z');
const policy={time_zone:'Europe/Amsterdam'};
const record=(ref,revision=1)=>({ref,revision});
const makePlan=(records=[],dirty=false)=>({knowledge:records,architecture:{commit:'abc',dirty,refresh_needed:false},instructions:{records,refresh_needed:false}});
const due=(point,records=[],extra={})=>cadenceOffer({point,plan:makePlan(records),now,policy,...extra});
describe('Curator offers',()=>{
  it('batches accepted goals, offers at lane closure and startup, and deduplicates the same backlog',()=>{
    expect(due('goal-accepted',[record('#g001')]).offer).toBe(false);
    const records=[record('#g001'),record('#g002'),record('#ana#g003')];
    const goal=due('goal-accepted',records);
    expect(goal).toMatchObject({offer:true,pending_goals:3,scheduler_managed_by_cli:false});
    expect(due('idle',records,{offers:[{offer_id:goal.offer_id,decision:'declined'}]})).toMatchObject({offer:false,previous_decision:'declined'});
    expect(due('idle',[...records,record('#g004')],{offers:[{offer_id:goal.offer_id,decision:'declined'}]}).offer).toBe(true);
    expect(due('lane-closed',[record('#l001')]).offer).toBe(true);
    expect(due('start',records).offer).toBe(true);
    expect(due('idle',records,{plan:makePlan(records,true)}).blocked).toContain('Tracked changes');
  });
  it('uses the local nightly window, including DST and no new work, without duplicate prompts',()=>{
    expect(nightKey(now,policy)).toBe('2026-03-29');
    expect(nightKey(new Date('2026-03-29T00:30:00Z'),policy)).toBe('2026-03-28');
    const offer=due('nightly');
    expect(offer.offer).toBe(true);
    expect(due('nightly',[],{offers:[{offer_id:offer.offer_id,decision:'offered'}]}).offer).toBe(false);
    const checkpoints=['architecture','knowledge','instructions'].map(stream=>({stream,at:now.toISOString()}));
    expect(due('nightly',[],{checkpoints}).offer).toBe(false);
    expect(due('nightly',[],{checkpoints:checkpoints.slice(0,2)}).offer).toBe(true);
    expect(()=>cadencePolicy({nightly_hour:24})).toThrow('Invalid');
  });
  it('records an answer only to an unanswered offer',()=>{
    const offer=due('nightly'),events=[{offer_id:offer.offer_id,point:'nightly',decision:'offered'}];
    const data={offer_id:offer.offer_id,decision:'accepted',actor:'user',reason:'User approved scoped review'};
    expect(offerResponse(data,events)).toMatchObject({point:'nightly',decision:'accepted'});
    expect(()=>offerResponse(data,[...events,{...data,point:'nightly'}])).toThrow('No unanswered');
    expect(()=>offerResponse({...data,decision:'maybe'},events)).toThrow('required');
  });
  it('validates instruction audit coverage, provenance and validation without confusing it with authorization enforcement',()=>{
    const c={path:'AGENTS.md',rationale:'Clarify an approved workflow',evidence:['#g1#r2'],validation:['Checked current commands']};
    expect(isInstructionPath('.agents/skills/custom/references/work.md')).toBe(true);
    expect(isInstructionPath('vendor/AGENTS.md')).toBe(false);
    expect(instructionReceipt({authorization:'User approved project-local maintenance',changes:[c]},['AGENTS.md','src/a.js']).changes).toEqual([c]);
    expect(()=>instructionReceipt({authorization:'approved',changes:[]},['AGENTS.md'])).toThrow('every changed instruction');
    expect(()=>instructionReceipt({authorization:'approved',changes:[{...c,evidence:[]}]},['AGENTS.md'])).toThrow('evidence');
    expect(()=>instructionReceipt({authorization:'approved',changes:[c]},['src/a.js'])).toThrow('changed path');
  });
});
