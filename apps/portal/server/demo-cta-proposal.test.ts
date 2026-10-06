import {expect,test} from 'bun:test';
import {demoCtaProposal} from './demo-cta-operations';
import {ApiError} from './core';
const contentId='01ARZ3NDEKTSV4RRFFQ69G5FAV',screenId='01ARZ3NDEKTSV4RRFFQ69G5FAW',ctaId='01ARZ3NDEKTSV4RRFFQ69G5FAX';
const source='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',latest='ffffffff-1111-2222-3333-444444444444';
const create={generation:2,action:'create' as const,ctaId:null,cta:{title:' Continue ',accessibleText:' Continue to next screen ',rect:{x:.1,y:.2,width:.3,height:.15},destination:{type:'next' as const},style:'primary' as const},placement:{screenId,previousOverlayId:null,nextOverlayId:null},expectedRevision:7,sourceOperationId:null,expectedOperationId:null};
test('CTA HTTP proposal uses exact neutral Overlay placement and canonical create input',()=>{
 expect(demoCtaProposal(contentId,create)).toEqual({...create,cta:{...create.cta,title:'Continue',accessibleText:'Continue to next screen'}});
});
test('CTA reviewed delete and actor inverses retain independent source and latest UUID guards',()=>{
 const deletion={...create,action:'delete' as const,ctaId,cta:null};
 expect(demoCtaProposal(contentId,deletion)).toEqual(deletion);
 for(const action of ['remove','restore'] as const){
  const inverse={...deletion,action,expectedRevision:null,sourceOperationId:source.toUpperCase(),expectedOperationId:latest.toUpperCase()};
  expect(demoCtaProposal(contentId,inverse)).toEqual({...inverse,sourceOperationId:source,expectedOperationId:latest});
 }
});
test.each([
 {...create,contentId},
 {...create,guideId:null},
 {...create,placement:{screenId,previousGuideId:null,nextGuideId:null}},
 {...create,placement:{...create.placement,previousOverlayId:ctaId,nextOverlayId:ctaId}},
 {...create,ctaId},
 {...create,expectedRevision:null},
 {...create,sourceOperationId:source},
 {...create,cta:{...create.cta,rect:{x:.9,y:.2,width:.3,height:.15}}},
 {...create,cta:{...create.cta,style:'danger'}},
 {...create,cta:{...create.cta,trigger:'hover'}},
 {...create,cta:{...create.cta,destination:{type:'url',url:'javascript:alert(1)'}}},
 {...create,action:'delete',ctaId,cta:null,expectedRevision:null},
 {...create,action:'restore',ctaId,cta:null,expectedRevision:7,sourceOperationId:source,expectedOperationId:latest},
 {...create,action:'remove',ctaId,cta:null,expectedRevision:null,sourceOperationId:source,expectedOperationId:null},
 {...create,action:'restore',ctaId,cta:null,expectedRevision:null,sourceOperationId:'not-a-uuid',expectedOperationId:latest},
])('CTA HTTP proposal rejects widened grammar and missing causal/review guards %#',body=>{
 try{demoCtaProposal(contentId,body);throw new Error('Expected rejection');}
 catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(422);}
});
