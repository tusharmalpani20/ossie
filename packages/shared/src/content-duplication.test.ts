import { expect, test } from 'bun:test';
import { canonicalContentDuplicateProposal, validateContentDuplicateProposal, validateContentDuplicateReview,
  validateContentDuplicateReceipt, validateContentDuplicateReceiptForProposal } from './content-duplication';

const projectId='01K6M000000000000000000001',sourceId='01K6M000000000000000000002',copyId='01K6M000000000000000000003';
const operationId='abcdef01-2345-0000-0000-123456789abc';
const proposal={sourceContentId:sourceId,kind:'document' as const,generation:2,revision:9,sourceDigest:'a'.repeat(64),sourceTitle:'  Saved 🐙  ',title:'  New copy  '};
const review={projectId,sourceContentId:sourceId,kind:'document' as const,generation:2,revision:9,sourceDigest:proposal.sourceDigest,sourceTitle:proposal.sourceTitle,counts:{sections:2,blocks:7,steps:1},mediaCount:2};
const receipt={operationId,projectId,source:{id:sourceId,kind:'document' as const,title:proposal.sourceTitle,generation:2,revision:9,digest:proposal.sourceDigest},copy:{id:copyId,kind:'document' as const,title:'New copy',generation:1 as const,revision:1 as const},historyId:'01K6M000000000000000000004',auditEventId:'01K6M000000000000000000005',createdAt:'2026-10-05T12:34:56.789Z'};
const expected={projectId,operationId,proposal};

test('proposal normalization preserves saved labels and stable canonical ordering while rejecting ambiguous shape',()=>{
  expect(validateContentDuplicateProposal(proposal)).toEqual({...proposal,title:'New copy'});
  expect(canonicalContentDuplicateProposal(proposal)).toBe(JSON.stringify({sourceContentId:sourceId,kind:'document',generation:2,revision:9,sourceDigest:'a'.repeat(64),sourceTitle:'  Saved 🐙  ',title:'New copy'}));
  for(const value of [{...proposal,extra:true},{...proposal,title:' '},{...proposal,title:'x'.repeat(256)},{...proposal,sourceTitle:' '},{...proposal,sourceDigest:'A'.repeat(64)},{...proposal,generation:0},{...proposal,revision:1.2},{...proposal,kind:'other'},{...proposal,sourceContentId:sourceId.toLowerCase()},{...proposal,sourceTitle:'bad\0source'},{...proposal,title:'bad\0copy'}]){
    expect(validateContentDuplicateProposal(value)).toBeNull();expect(()=>canonicalContentDuplicateProposal(value)).toThrow();
  }
});
test('both kinds review valid visible bounds, including empty and multiple-parent Drafts, without sharing count objects',()=>{
  const document=validateContentDuplicateReview(review);expect(document).toEqual(review);expect(document?.counts).not.toBe(review.counts);
  expect(validateContentDuplicateReview({...review,counts:{sections:200,blocks:0,steps:0},mediaCount:0})).not.toBeNull();
  const demo={...review,kind:'demo' as const,counts:{chapters:3,screens:2,guides:200},mediaCount:1};expect(validateContentDuplicateReview(demo)).toEqual(demo);
  expect(validateContentDuplicateReview({...demo,counts:{chapters:1,screens:0,guides:0},mediaCount:0})).not.toBeNull();
  for(const value of [{...review,counts:{sections:0,blocks:0,steps:0}},{...review,counts:{sections:201,blocks:7,steps:1}},{...review,counts:{sections:2,blocks:201,steps:1}},{...review,counts:{sections:2,blocks:1,steps:2}},{...review,mediaCount:9},{...review,counts:{...review.counts,hidden:1}},{...review,counts:{chapters:1,screens:1,guides:1}},{...demo,counts:{chapters:1,screens:0,guides:1},mediaCount:0},{...demo,counts:{chapters:1,screens:1,guides:201}},{...demo,mediaCount:4}])expect(validateContentDuplicateReview(value)).toBeNull();
});
test('card-only Demo reviews accept zero originals, including Welcome card actions', () => {
  // Aggregate review counts do not identify Screen types or actual media references.
  for (const screens of [1, 2, 200]) {
    for (const ctas of [0, 1]) {
      const cardReview = { ...review, kind: 'demo' as const,
        counts: { chapters: 1, screens, guides: 0, ...(ctas ? { ctas } : {}) }, mediaCount: 0 };
      expect(validateContentDuplicateReview(cardReview)).toEqual(cardReview);
    }
  }
});

test('review excludes malformed scope, private payload and non-JSON exact-key aliases',()=>{
  for(const value of [{...review,projectId:'8'+'0'.repeat(25)},{...review,sourceTitle:''},{...review,sourceTitle:'x'.repeat(256)},{...review,sourceTitle:'bad\0title'},{...review,revision:NaN},{...review,generation:Number.MAX_SAFE_INTEGER+1},{...review,sourceDigest:'bad'},{...review,mediaCount:-1},{...review,draft:{}},Object.assign(Object.create(null),review),{...review,[Symbol('private')]:1},{...review,counts:{...review.counts,[Symbol('private')]:1}}])expect(validateContentDuplicateReview(value)).toBeNull();
});
test('receipt retains immutable initial copy metadata and exact frozen proposal binding for either kind',()=>{
  const value=validateContentDuplicateReceiptForProposal(receipt,expected);expect(value).toEqual(receipt);expect(value?.source).not.toBe(receipt.source);expect(value?.copy).not.toBe(receipt.copy);
  expect(validateContentDuplicateReceipt(receipt)).toEqual(receipt);
  const demo={...receipt,source:{...receipt.source,kind:'demo' as const},copy:{...receipt.copy,kind:'demo' as const}};
  expect(validateContentDuplicateReceiptForProposal(demo,{...expected,proposal:{...proposal,kind:'demo'}})).toEqual(demo);
  for(const value of [{...receipt,projectId:copyId},{...receipt,operationId:'00000000-0000-0000-0000-000000000000'},{...receipt,source:{...receipt.source,id:copyId}},{...receipt,source:{...receipt.source,title:'Latest source title'}},{...receipt,source:{...receipt.source,revision:10}},{...receipt,source:{...receipt.source,generation:3}},{...receipt,source:{...receipt.source,digest:'b'.repeat(64)}},{...receipt,source:{...receipt.source,kind:'demo' as const},copy:{...receipt.copy,kind:'demo' as const}},{...receipt,copy:{...receipt.copy,title:'Latest renamed copy'}}])expect(validateContentDuplicateReceiptForProposal(value,expected)).toBeNull();
  expect(validateContentDuplicateReceiptForProposal(receipt,{...expected,proposal:{...proposal,extra:true}})).toBeNull();
  expect(validateContentDuplicateReceiptForProposal(receipt,{...expected,operationId:operationId.toUpperCase()})).toBeNull();
});
test('receipt rejects foreign kind, current-state substitutions, noncanonical dates/IDs and private fields',()=>{
  for(const value of [{...receipt,operationId:operationId.toUpperCase()},{...receipt,createdAt:'2026-10-05T12:34:56Z'},{...receipt,createdAt:'2026-02-30T12:34:56.789Z'},{...receipt,createdAt:'2026-10-05T12:34:56.789+00:00'},{...receipt,historyId:'bad'},{...receipt,copy:{...receipt.copy,id:sourceId}},{...receipt,copy:{...receipt.copy,id:receipt.historyId}},{...receipt,copy:{...receipt.copy,id:receipt.auditEventId}},{...receipt,copy:{...receipt.copy,title:' New copy '}},{...receipt,copy:{...receipt.copy,revision:2}},{...receipt,copy:{...receipt.copy,generation:2}},{...receipt,copy:{...receipt.copy,kind:'demo'}},{...receipt,source:{...receipt.source,revision:0}},{...receipt,source:{...receipt.source,title:' '}},{...receipt,source:{...receipt.source,privateDraft:{}}},{...receipt,copy:{...receipt.copy,[Symbol('extra')]:true}},{...receipt,actorId:projectId},Object.assign(Object.create(null),receipt)])expect(validateContentDuplicateReceipt(value)).toBeNull();
});

test('mixed Demo review names nonzero CTA counts while legacy reviews keep exactly their old JSON fields', () => {
  const legacy = { ...review, kind: 'demo' as const, counts: { chapters: 1, screens: 1, guides: 1 }, mediaCount: 1 };
  const parsed = validateContentDuplicateReview(legacy);
  expect(parsed).not.toBeNull();
  expect(JSON.stringify(parsed?.counts)).toBe('{"chapters":1,"screens":1,"guides":1}');
  expect(Object.hasOwn(parsed!.counts, 'ctas')).toBe(false);
  const mixed = { ...legacy, counts: { ...legacy.counts, ctas: 2 } };
  const accepted = validateContentDuplicateReview(mixed);
  expect(accepted).toEqual(mixed);
  expect(accepted?.counts).not.toBe(mixed.counts);
  expect(validateContentDuplicateReview({ ...legacy, counts: { chapters: 1, screens: 1, guides: 0, ctas: 200 } })).not.toBeNull();
  for (const ctas of [0, -1, 1.5, 201, NaN, '2', undefined])
    expect(validateContentDuplicateReview({ ...legacy, counts: { ...legacy.counts, ctas } })).toBeNull();
  expect(validateContentDuplicateReview({ ...legacy, counts: { chapters: 1, screens: 1, guides: 199, ctas: 2 } })).toBeNull();
  expect(validateContentDuplicateReview({ ...legacy, mediaCount: 0, counts: { chapters: 1, screens: 0, guides: 0, ctas: 1 } })).toBeNull();
  expect(validateContentDuplicateReview({ ...mixed, counts: { ...mixed.counts, [Symbol('alias')]: 1 } })).toBeNull();
  expect(validateContentDuplicateReview({ ...mixed, counts: { ...mixed.counts, hidden: 1 } })).toBeNull();
  expect(validateContentDuplicateReview({ ...review, counts: { ...review.counts, ctas: 1 } })).toBeNull();
});
test('Demo copy reviews count Highlights separately with strict nonzero omission and one mixed overlay limit',()=>{
 const demo={...review,kind:'demo' as const,counts:{chapters:1,screens:1,guides:1},mediaCount:1};
 for(const counts of [{...demo.counts,highlights:2},{...demo.counts,ctas:3,highlights:2},{chapters:1,screens:1,guides:0,highlights:200}])expect(validateContentDuplicateReview({...demo,counts})).toEqual({...demo,counts});
 expect(JSON.stringify(validateContentDuplicateReview(demo)?.counts)).toBe('{"chapters":1,"screens":1,"guides":1}');
 for(const highlights of [0,-1,1.5,201,undefined,'2'])expect(validateContentDuplicateReview({...demo,counts:{...demo.counts,highlights}})).toBeNull();
 expect(validateContentDuplicateReview({...demo,counts:{...demo.counts,ctas:100,highlights:100}})).toBeNull();
 expect(validateContentDuplicateReview({...demo,counts:{chapters:1,screens:0,guides:0,highlights:1},mediaCount:0})).toBeNull();
});

test('copy review includes an optional distinct cover without widening visible-content limits', () => {
  for (const value of [
    {...review,counts:{sections:1,blocks:0,steps:0},mediaCount:1},
    {...review,counts:{sections:1,blocks:200,steps:200},mediaCount:201},
    {...review,kind:'demo' as const,counts:{chapters:1,screens:0,guides:0},mediaCount:1},
    {...review,kind:'demo' as const,counts:{chapters:1,screens:200,guides:200},mediaCount:201},
  ]) {
    expect(validateContentDuplicateReview(value)).toEqual(value);
    expect(validateContentDuplicateReview({...value,mediaCount:value.mediaCount+1})).toBeNull();
  }
  expect(validateContentDuplicateReview({...review,counts:{sections:1,blocks:201,steps:0},mediaCount:201})).toBeNull();
});
