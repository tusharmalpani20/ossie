import {expect,test} from 'bun:test';
import {demoTextNoteProposal} from './demo-text-note-operations';
const contentId='01ARZ3NDEKTSV4RRFFQ69G5FAV',screenId='01ARZ3NDEKTSV4RRFFQ69G5FAW',noteId='01ARZ3NDEKTSV4RRFFQ69G5FAX';
const source='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',latest='ffffffff-1111-2222-3333-444444444444';
const create={generation:2,action:'create' as const,noteId:null,note:{title:'  Caption 🐙  ',rect:{x:.1,y:.2,width:.3,height:.15}},placement:{screenId,previousOverlayId:null,nextOverlayId:null},expectedRevision:7,sourceOperationId:null,expectedOperationId:null};
test('Text note HTTP Create accepts only initial Name and rectangle; retained prose is server-owned',()=>{
 expect(demoTextNoteProposal(contentId,create)).toEqual({...create,note:{title:'Caption 🐙',rect:create.note.rect}});
 const deletion={...create,action:'delete' as const,noteId,note:null};
 expect(demoTextNoteProposal(contentId,deletion)).toEqual(deletion);
 for(const action of ['remove','restore'] as const){
  const inverse={...deletion,action,expectedRevision:null,sourceOperationId:source.toUpperCase(),expectedOperationId:latest.toUpperCase()};
  expect(demoTextNoteProposal(contentId,inverse)).toEqual({...inverse,sourceOperationId:source,expectedOperationId:latest});
 }
 expect(create.note.title).toBe('  Caption 🐙  ');
});
test.each([
 {...create,contentId}, {...create,highlightId:null}, {...create,noteId},
 {...create,note:{...create.note,body:{type:'doc',content:[]}}},
 {...create,note:{...create.note,trigger:'click'}},
 {...create,note:{...create.note,destination:{type:'finish'}}},
 {...create,note:{...create.note,rect:{x:.9,y:.2,width:.3,height:.15}}},
 {...create,expectedRevision:null}, {...create,sourceOperationId:source},
 {...create,placement:{screenId,previousGuideId:null,nextGuideId:null}},
 {...create,action:'delete',noteId,note:null,expectedRevision:null},
 {...create,action:'restore',noteId,note:null,expectedRevision:7,sourceOperationId:source,expectedOperationId:latest},
 {...create,action:'remove',noteId,note:null,expectedRevision:null,sourceOperationId:source,expectedOperationId:null},
])('Text note HTTP rejects caller prose, widened action schemas and missing fences %#',body=>{
 expect(()=>demoTextNoteProposal(contentId,body)).toThrow(expect.objectContaining({status:422}));
});
