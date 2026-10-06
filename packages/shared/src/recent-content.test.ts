import {expect,test} from 'bun:test';
import {validateRecentContents} from './recent-content';
const id=(n:number)=>`01K6M000000000000000000${String(n).padStart(3,'0')}`;
const projectId=id(1),time='2026-10-06T12:00:00.000Z';
const doc=(n=3)=>({id:id(n),projectId,kind:'document' as const,title:'  Original title  ',updatedAt:time,hasPublication:true,stepCount:0});
const demo=(n=2)=>({id:id(n),projectId,kind:'demo' as const,title:'Review',updatedAt:time,hasPublication:false,screenCount:8});
test('recents copies exact mixed DTO and preserves padded title and empty content counts',()=>{
 const raw={projectId,items:[doc(),demo()]};const parsed=validateRecentContents(raw,projectId);
 expect(parsed).toEqual(raw);raw.items[0]!.title='Changed';expect(parsed).toEqual({projectId,items:[doc(),demo()]});
 expect(validateRecentContents({projectId,items:[]},projectId)).toEqual({projectId,items:[]});
});
test('recents rejects extra/private fields, wrong project, duplicate IDs, count grammar and order',()=>{
 const valid={projectId,items:[doc(),demo()]};
 for(const bad of [null,{...valid,summary:'private'},{...valid,projectId:id(9)}, {...valid,items:[doc(),doc()]},{...valid,items:[demo(),doc()]}, {...valid,items:Array.from({length:7},(_,i)=>doc(9-i))}, ...[
  {...doc(),projectId:id(9)},{...doc(),kind:'pdf'},{...doc(),title:' '},{...doc(),title:'x'.repeat(256)},{...doc(),title:'bad\0'},
  {...doc(),hasPublication:1},{...doc(),stepCount:-1},{...doc(),stepCount:.5},{...doc(),stepCount:Number.MAX_SAFE_INTEGER+1},{...doc(),screenCount:0},{...demo(),stepCount:0},
  {...doc(),updatedAt:'invalid'},{...doc(),updatedAt:'2026-02-30T12:00:00.000Z'},{...doc(),updatedAt:'2026-10-06T12:00:00+00:00'},{...doc(),updatedAt:'x'.repeat(41)},{...doc(),summary:'private'},{...doc(),id:'bad'},
 ].map(row=>({projectId,items:[row]}))])expect(validateRecentContents(bad,projectId)).toBeNull();
 expect(validateRecentContents({projectId,items:[{...doc(),updatedAt:'2026-10-05T12:00:00.000Z'},demo()]},projectId)).toBeNull();
 const hidden=Object.assign({},valid,{[Symbol('private')]:true});expect(validateRecentContents(hidden,projectId)).toBeNull();
});

test('same transmitted millisecond uses descending ID despite different original submillisecond instants',()=>{
 // PostgreSQL microseconds are intentionally absent from this wire contract.
 const high=doc(9),low=demo(2),page={projectId,items:[high,low]};
 expect(validateRecentContents(page,projectId)).toEqual(page);
 expect(validateRecentContents({projectId,items:[low,high]},projectId)).toBeNull();
});
