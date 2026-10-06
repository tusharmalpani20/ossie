import {expect,test} from 'bun:test';
import {demoHighlightSaveProposal} from './demo-highlight-saves';
import {ApiError} from './core';
const contentId='01ARZ3NDEKTSV4RRFFQ69G5FAV',highlightId='01ARZ3NDEKTSV4RRFFQ69G5FAX';
const source='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',latest='ffffffff-1111-2222-3333-444444444444';
const before={title:'  Literal target 🐙  ',tooltip:'  Exact tooltip\nsecond line  ',rect:{x:.1,y:.2,width:.3,height:.15},style:'outline' as const,intensity:'medium' as const,color:'primary' as const};
const after={title:'  Edited target  ',tooltip:'Updated tooltip',rect:{x:.2,y:.3,width:.4,height:.2},style:'scrim' as const,intensity:'high' as const,color:'highlight' as const};
const p={generation:2,action:'change' as const,highlightId,before,after,expectedRevision:7,sourceOperationId:null,expectedOperationId:null};
test('Highlight Save preserves all six literal coupled fields and returns independent canonical copies',()=>{
 const received=demoHighlightSaveProposal(contentId,p);expect(received).toEqual(p);expect(received.before).not.toBe(before);expect(received.before.rect).not.toBe(before.rect);expect(received.after).not.toBe(after);expect(received.before.title).toBe('  Literal target 🐙  ');expect(received.before.tooltip).toBe('  Exact tooltip\nsecond line  ');
});
test('Highlight Save inverses preserve complete source orientation and distinct original/latest UUIDs',()=>{
 for(const action of ['undo','redo'] as const){const q={...p,action,expectedRevision:null,sourceOperationId:source.toUpperCase(),expectedOperationId:latest.toUpperCase()};expect(demoHighlightSaveProposal(contentId,q)).toEqual({...q,sourceOperationId:source,expectedOperationId:latest});}
});
test.each([
 {...p,contentId}, {...p,ctaId:highlightId}, {...p,guideId:highlightId},
 {...p,after:before}, {...p,after:{...before,rect:{height:.15,width:.3,y:.2,x:.1}}},
 {...p,before:{...before,title:'  '}}, {...p,after:{...after,tooltip:'x'.repeat(4001)}},
 {...p,after:{...after,rect:{x:.9,y:.2,width:.3,height:.15}}},
 {...p,after:{...after,destination:{type:'finish'}}}, {...p,after:{...after,trigger:'click'}},
 {...p,after:{...after,style:'primary'}}, {...p,after:{...after,intensity:'extreme'}}, {...p,after:{...after,color:'#fff'}},
 {...p,expectedRevision:null}, {...p,sourceOperationId:source}, {...p,expectedOperationId:latest},
 {...p,action:'undo',expectedRevision:7,sourceOperationId:source,expectedOperationId:latest},
 {...p,action:'redo',expectedRevision:null,sourceOperationId:source,expectedOperationId:null},
 {...p,action:'undo',expectedRevision:null,sourceOperationId:'not-a-uuid',expectedOperationId:latest},
])('Highlight Save HTTP grammar rejects no-ops, widened fields and missing reviewed/source guards %#',body=>{
 try{demoHighlightSaveProposal(contentId,body);throw Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(422);}
});
test('maximum valid literal Unicode Save bundles survive escaped JSON without Create normalization',()=>{
 const title='🐙'.repeat(500),tooltip='🐙'.repeat(2000),input={...p,before:{...before,title,tooltip},after:{...after,title,tooltip}};
 const escaped=JSON.stringify(input).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 expect(demoHighlightSaveProposal(contentId,JSON.parse(escaped))).toEqual(input);
});
