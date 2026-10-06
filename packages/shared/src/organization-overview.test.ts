import {expect,test} from 'bun:test';
import {validateOrganizationOverview} from './organization-overview';
const id=(n:number)=>`01K6M000000000000000000${String(n).padStart(3,'0')}`;
const organizationId=id(1),row=(n=3)=>({id:id(n),projectId:id(2),projectName:'  Review  ',kind:'document' as const,title:'  Article  ',updatedAt:'2026-10-06T12:00:00.000Z'});
const page=()=>({organizationId,totals:{projects:1,documents:1,demos:0,members:4},recent:[row()]});
test('overview copies minimal counts/recent data and preserves literal names; truthful empty succeeds',()=>{
 const input=page(),parsed=validateOrganizationOverview(input,organizationId);expect(parsed).toEqual(input);input.totals.projects=9;input.recent[0]!.title='Changed';expect(parsed).toEqual(page());
 expect(validateOrganizationOverview({organizationId,totals:{projects:0,documents:0,demos:0,members:1},recent:[]},organizationId)).toEqual({organizationId,totals:{projects:0,documents:0,demos:0,members:1},recent:[]});
});
test('overview rejects wrong scope, private fields, impossible counts, duplicate/order and malformed timestamps',()=>{
 for(const bad of [null,{...page(),people:[]},{...page(),organizationId:id(9)},{...page(),totals:{...page().totals,people:[]}}, ...[-1,.5,Number.MAX_SAFE_INTEGER+1].map(documents=>({...page(),totals:{...page().totals,documents}})),{...page(),recent:[]}, {organizationId,totals:{projects:1,documents:2,demos:0,members:4},recent:[row(),row()]}, ...[
  {...row(),projectId:'bad'},{...row(),kind:'pdf'},{...row(),title:' '},{...row(),title:'x'.repeat(256)},{...row(),projectName:'x'.repeat(121)},{...row(),updatedAt:'invalid'},{...row(),updatedAt:'2026-02-30T12:00:00.000Z'},{...row(),updatedAt:'2026-10-06T12:00:00+00:00'},{...row(),summary:'private'},
 ].map(r=>({...page(),recent:[r]}))])expect(validateOrganizationOverview(bad,organizationId)).toBeNull();
 const two={organizationId,totals:{projects:1,documents:2,demos:0,members:4},recent:[row(9),row(3)]};expect(validateOrganizationOverview(two,organizationId)).toEqual(two);expect(validateOrganizationOverview({...two,recent:[row(3),row(9)]},organizationId)).toBeNull();
 expect(validateOrganizationOverview({...two,recent:[{...row(9),updatedAt:'2026-10-05T12:00:00.000Z'},row(3)]},organizationId)).toBeNull();
 expect(validateOrganizationOverview(Object.assign(page(),{[Symbol('private')]:true}),organizationId)).toBeNull();
});
test('overview accepts six recent mixed records from a larger collection and rejects an over-cap disclosure',()=>{
 const recent=Array.from({length:6},(_,i)=>({...row(9-i),kind:i%2?'demo' as const:'document' as const}));
 const input={organizationId,totals:{projects:2,documents:8,demos:4,members:10},recent};
 expect(validateOrganizationOverview(input,organizationId)).toEqual(input);
 expect(validateOrganizationOverview({...input,recent:[...recent,row(2)]},organizationId)).toBeNull();
});
test('overview refuses recent kinds and Projects that contradict its coherent totals',()=>{
 const document=row(),demo={...row(2),projectId:id(8),kind:'demo' as const};
 for(const input of [
  {organizationId,totals:{projects:1,documents:0,demos:1,members:1},recent:[document]},
  {organizationId,totals:{projects:1,documents:1,demos:0,members:1},recent:[demo]},
  {organizationId,totals:{projects:1,documents:1,demos:1,members:1},recent:[document,demo]},
  {organizationId,totals:{projects:0,documents:1,demos:0,members:1},recent:[document]},
  {organizationId,totals:{projects:0,documents:0,demos:7,members:1},recent:Array.from({length:6},(_,i)=>({...demo,id:id(9-i)}))},
 ])expect(validateOrganizationOverview(input,organizationId)).toBeNull();
 const valid={organizationId,totals:{projects:2,documents:1,demos:1,members:1},recent:[document,demo]};
 expect(validateOrganizationOverview(valid,organizationId)).toEqual(valid);
});
