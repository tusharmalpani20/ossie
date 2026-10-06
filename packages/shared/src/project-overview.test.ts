import {expect,test} from 'bun:test';
import {validateProjectOverview} from './project-overview';
const id=(n:number)=>`01K6M000000000000000000${String(n).padStart(3,'0')}`,projectId=id(1);
const doc=()=>({id:id(3),projectId,kind:'document' as const,title:'  Review  ',updatedAt:'2026-10-06T12:00:00.000Z',hasPublication:true,stepCount:2});
const demo=()=>({id:id(2),projectId,kind:'demo' as const,title:'Demo',updatedAt:'2026-10-06T12:00:00.000Z',hasPublication:false,screenCount:0});
const page=()=>({projectId,totals:{documents:1,demos:1,mediaAssets:4,activeLinks:3},recent:[doc(),demo()]});
test('Project overview copies exact minimal totals and existing recent union, with truthful empty',()=>{
 const input=page(),parsed=validateProjectOverview(input,projectId);expect(parsed).toEqual(input);input.totals.activeLinks=9;input.recent[0]!.title='Changed';expect(parsed).toEqual(page());
 const empty={projectId,totals:{documents:0,demos:0,mediaAssets:0,activeLinks:0},recent:[]};expect(validateProjectOverview(empty,projectId)).toEqual(empty);
});
test('Project overview rejects wrong scope/private fields/counts and inconsistent recent cardinality/kinds',()=>{
 for(const bad of [null,{...page(),projectId:id(9)},{...page(),people:[]},{...page(),totals:{...page().totals,publications:9}},...[-1,.5,Number.MAX_SAFE_INTEGER+1].map(mediaAssets=>({...page(),totals:{...page().totals,mediaAssets}})),{...page(),recent:[]},{...page(),recent:[doc(),doc()]},{...page(),recent:[demo(),doc()]},{...page(),totals:{...page().totals,documents:0,demos:2}},{...page(),recent:[{...doc(),projectId:id(9)},demo()]},{...page(),recent:[{...doc(),summary:'Private'},demo()]},{...page(),recent:[{...doc(),updatedAt:'invalid'},demo()]},{...page(),recent:[{...doc(),screenCount:9},demo()]}])expect(validateProjectOverview(bad,projectId)).toBeNull();
 expect(validateProjectOverview(Object.assign(page(),{[Symbol('private')]:true}),projectId)).toBeNull();
});
test('Project overview bounds recents to six while allowing independent media/link totals',()=>{
 const input={projectId,totals:{documents:8,demos:0,mediaAssets:0,activeLinks:15},recent:Array.from({length:6},(_,i)=>({...doc(),id:id(9-i)}))};expect(validateProjectOverview(input,projectId)).toEqual(input);expect(validateProjectOverview({...input,recent:[...input.recent,doc()]},projectId)).toBeNull();
});
test('active Links require at least one active Content while Media Assets remain independent',()=>{
 const empty={projectId,totals:{documents:0,demos:0,mediaAssets:4,activeLinks:1},recent:[]};
 expect(validateProjectOverview(empty,projectId)).toBeNull();
 expect(validateProjectOverview({...empty,totals:{...empty.totals,activeLinks:0}},projectId)).toEqual({...empty,totals:{...empty.totals,activeLinks:0}});
});
