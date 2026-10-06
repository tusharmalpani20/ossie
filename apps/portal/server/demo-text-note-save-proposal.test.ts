import {expect,test} from 'bun:test';
import {demoTextNoteSaveProposal} from './demo-text-note-saves';
import {ApiError} from './core';
const contentId='01ARZ3NDEKTSV4RRFFQ69G5FAV',noteId='01ARZ3NDEKTSV4RRFFQ69G5FAX';
const source='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',latest='ffffffff-1111-2222-3333-444444444444';
const before={rect:{x:.1,y:.2,width:.3,height:.15}},after={rect:{x:.2,y:.3,width:.4,height:.2}};
const p={generation:2,action:'change' as const,noteId,before,after,expectedRevision:7,sourceOperationId:null,expectedOperationId:null};
test('Text note position HTTP proposal copies only canonical rectangle bundles',()=>{
 const received=demoTextNoteSaveProposal(contentId,p);expect(received).toEqual(p);expect(received.before).not.toBe(before);expect(received.before.rect).not.toBe(before.rect);expect(received.after).not.toBe(after);
});
test('Text note position inverses keep distinct source/latest UUIDs and null revision',()=>{
 for(const action of ['undo','redo'] as const){const q={...p,action,expectedRevision:null,sourceOperationId:source.toUpperCase(),expectedOperationId:latest.toUpperCase()};expect(demoTextNoteSaveProposal(contentId,q)).toEqual({...q,sourceOperationId:source,expectedOperationId:latest});}
});
test.each([
 {...p,contentId}, {...p,ctaId:noteId}, {...p,highlightId:noteId}, {...p,guideId:noteId},
 {...p,after:before}, {...p,after:{rect:{height:.15,width:.3,y:.2,x:.1}}},
 {...p,after:{...after,title:'Peer prose'}}, {...p,before:{...before,body:{type:'doc',content:[]}}},
 {...p,after:{...after,style:'outline'}}, {...p,after:{...after,destination:{type:'finish'}}},
 {...p,after:{rect:{...after.rect,x:.9}}}, {...p,after:{rect:{...after.rect,width:0}}}, {...p,after:{rect:{...after.rect,x:NaN}}},
 {...p,expectedRevision:null}, {...p,expectedRevision:2147483647}, {...p,expectedRevision:0}, {...p,generation:1000000000},
 {...p,sourceOperationId:source}, {...p,expectedOperationId:latest},
 {...p,action:'undo',expectedRevision:7,sourceOperationId:source,expectedOperationId:latest},
 {...p,action:'redo',expectedRevision:null,sourceOperationId:source,expectedOperationId:null},
 {...p,action:'undo',expectedRevision:null,sourceOperationId:'not-a-uuid',expectedOperationId:latest},
])('Text note position HTTP rejects widening, no-op, geometry or fence errors %#',body=>{
 try{demoTextNoteSaveProposal(contentId,body);throw Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(422);}
});
