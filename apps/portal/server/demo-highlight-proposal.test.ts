import {expect,test} from 'bun:test';
import {demoHighlightProposal} from './demo-highlight-operations';
import {ApiError} from './core';
const contentId='01ARZ3NDEKTSV4RRFFQ69G5FAV',screenId='01ARZ3NDEKTSV4RRFFQ69G5FAW',highlightId='01ARZ3NDEKTSV4RRFFQ69G5FAX';
const source='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',latest='ffffffff-1111-2222-3333-444444444444';
const create={generation:2,action:'create' as const,highlightId:null,highlight:{title:' Target ',tooltip:'  Exact optional tooltip 🐙  ',rect:{x:.1,y:.2,width:.3,height:.15},style:'outline' as const,intensity:'medium' as const,color:'highlight' as const},placement:{screenId,previousOverlayId:null,nextOverlayId:null},expectedRevision:7,sourceOperationId:null,expectedOperationId:null};
test('Highlight HTTP proposal preserves literal tooltip and canonical visual input without action fields',()=>{
 expect(demoHighlightProposal(contentId,create)).toEqual({...create,highlight:{...create.highlight,title:'Target'}});
});
test('reviewed Delete and actor inverses carry separate original and latest UUID guards',()=>{
 const deletion={...create,action:'delete' as const,highlightId,highlight:null};expect(demoHighlightProposal(contentId,deletion)).toEqual(deletion);
 for(const action of ['remove','restore'] as const){const inverse={...deletion,action,expectedRevision:null,sourceOperationId:source.toUpperCase(),expectedOperationId:latest.toUpperCase()};expect(demoHighlightProposal(contentId,inverse)).toEqual({...inverse,sourceOperationId:source,expectedOperationId:latest});}
});
test.each([
 {...create,contentId}, {...create,guideId:null},
 {...create,placement:{screenId,previousGuideId:null,nextGuideId:null}},
 {...create,placement:{...create.placement,previousOverlayId:highlightId,nextOverlayId:highlightId}},
 {...create,highlightId}, {...create,expectedRevision:null}, {...create,sourceOperationId:source},
 {...create,highlight:{...create.highlight,rect:{x:.9,y:.2,width:.3,height:.15}}},
 {...create,highlight:{...create.highlight,style:'primary'}},
 {...create,highlight:{...create.highlight,intensity:'extreme'}},
 {...create,highlight:{...create.highlight,color:'#ffffff'}},
 {...create,highlight:{...create.highlight,trigger:'click'}},
 {...create,highlight:{...create.highlight,destination:{type:'finish'}}},
 {...create,action:'delete',highlightId,highlight:null,expectedRevision:null},
 {...create,action:'restore',highlightId,highlight:null,expectedRevision:7,sourceOperationId:source,expectedOperationId:latest},
 {...create,action:'remove',highlightId,highlight:null,expectedRevision:null,sourceOperationId:source,expectedOperationId:null},
 {...create,action:'restore',highlightId,highlight:null,expectedRevision:null,sourceOperationId:'not-a-uuid',expectedOperationId:latest},
])('Highlight HTTP grammar rejects widened fields and missing reviewed/causal guards %#',body=>{
 try{demoHighlightProposal(contentId,body);throw Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(422);}
});
