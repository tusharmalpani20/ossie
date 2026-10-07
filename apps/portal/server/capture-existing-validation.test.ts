import { expect, test } from 'bun:test';
import type { CaptureDestination } from '@ossie/shared';
import { ApiError } from './core';
import { existingCaptureFinishProposal } from './capture-existing-validation';
import { finishProposal } from './content-validation';

const operationId = '1ea64a2c-5564-4e83-916f-5ef9a4c67268';
const id = (n: number) => `01K6M000000000000000000${String(n).padStart(3, '0')}`;
const destination = (kind: 'document' | 'demo'): Extract<CaptureDestination, { type: 'existing' }> => {
  const base = { type: 'existing' as const, contentId: id(1), expectedGeneration: 1, expectedRevision: 2 };
  return kind === 'document' ? { ...base, kind, placement: { sectionId: id(2), previousBlockId: id(3), nextBlockId: id(4) } }
    : { ...base, kind, placement: { chapterId: id(2), previousScreenId: id(3), nextScreenId: id(4) } };
};
const actions = () => [{ actionId: id(8), instruction: '  Read the source  ', altText: '  Article references  ' },
  { actionId: id(7), instruction: 'Compare publication dates', altText: 'Two dates' }];
const proposal = (kind: 'document' | 'demo' = 'document') => ({ operationId, revision: 4, destination: destination(kind), actions: actions() });
function rejects(body: unknown, frozen: unknown, status = 422) {
  try { existingCaptureFinishProposal(body, frozen); throw Error('Expected rejection'); }
  catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(status); expect((error as ApiError).data).toBeUndefined(); }
}

test('existing Finish binds the frozen target and copies reviewed actions in user order without identity overwrite', () => {
  for (const kind of ['document', 'demo'] as const) {
    const body = proposal(kind), before = JSON.stringify(body), parsed = existingCaptureFinishProposal(body, destination(kind));
    expect(parsed).toEqual({ ...body, actions: [{ actionId: id(8), instruction: 'Read the source', altText: 'Article references' }, body.actions[1]!] });
    expect(JSON.stringify(body)).toBe(before); expect(parsed.destination).not.toBe(body.destination);
    expect(parsed.actions).not.toBe(body.actions); expect(parsed.actions[1]).not.toBe(body.actions[1]);
    expect(Object.keys(parsed)).toEqual(['operationId', 'revision', 'destination', 'actions']);
  }
});

test('a fresh review can update authoring fences while Content, kind and the original parent/gap remain fixed', () => {
  const frozen = destination('document'), body = proposal();
  body.destination.expectedGeneration = 3; body.destination.expectedRevision = 400;
  expect(existingCaptureFinishProposal(body, frozen).destination).toEqual(body.destination);
  for (const changed of [destination('demo'), { ...body.destination, contentId: id(5) },
    { ...body.destination, placement: { sectionId: id(5), previousBlockId: id(3), nextBlockId: id(4) } },
    { ...body.destination, placement: { sectionId: id(2), previousBlockId: null, nextBlockId: id(4) } },
    { ...body.destination, placement: { sectionId: id(2), previousBlockId: id(3), nextBlockId: null } }])
    rejects({ ...body, destination: changed }, frozen, 409);
  rejects(body, { type: 'new', kind: 'document' }); rejects(body, { ...frozen, contentId: 'foreign' });
});

test('existing Finish rejects rename, source/asset claims, missing fields and invalid operation/version/action reviews', () => {
  const body = proposal(), frozen = destination('document');
  for (const extra of [{ title: 'Rename' }, { summary: 'Replace prose' }, { projectId: id(5) }, { organizationId: id(5) }, { fallback: 'new' }]) rejects({ ...body, ...extra }, frozen);
  for (const field of Object.keys(body)) { const missing = { ...body } as Record<string, unknown>; delete missing[field]; rejects(missing, frozen); }
  for (const revision of [0, -1, '4', 1.1, NaN, Infinity, 1000000001]) rejects({ ...body, revision }, frozen);
  rejects({ ...body, operationId: 'not-a-uuid' }, frozen);
  for (const badActions of [[], [body.actions[0], body.actions[0]], [{ ...body.actions[0], assetId: id(5) }],
    [{ ...body.actions[0], sourceUrl: 'https://foreign.test' }], [{ ...body.actions[0], instruction: '' }],
    [{ ...body.actions[0], altText: null }], [{ ...body.actions[0], instruction: 'x'.repeat(1001) }],
    [{ ...body.actions[0], altText: 'secret\0value' }], [{ ...body.actions[0], actionId: 'foreign' }]])
    rejects({ ...body, actions: badActions }, frozen);
});

test('exact empty gaps and the established 200-action boundary remain usable; larger batches reject', () => {
  const body = proposal(), frozen = destination('document');
  const placement = { sectionId: id(2), previousBlockId: null, nextBlockId: null };
  const batch = Array.from({ length: 200 }, (_, n) => ({ actionId: id(n + 10), instruction: 'Read source', altText: 'Source citation' }));
  const review = { ...body, destination: { ...body.destination, kind: 'document', placement }, actions: batch };
  expect(existingCaptureFinishProposal(review, { ...frozen, kind: 'document', placement }).actions).toHaveLength(200);
  rejects({ ...review, actions: [...batch, { actionId: id(211), instruction: 'Extra', altText: 'Extra' }] }, { ...frozen, kind: 'document', placement });
});

test('the existing new-Draft parser preserves its contract and still refuses existing destinations', () => {
  const body = proposal();
  const legacy = { ...body, destination: { type: 'new' as const, kind: 'document' as const }, title: '  New Document  ', summary: 'Summary' };
  expect(finishProposal(legacy)).toEqual({ ...legacy, title: 'New Document', actions: [{ actionId: id(8), instruction: 'Read the source', altText: 'Article references' }, body.actions[1]!] });
  expect(() => finishProposal({ ...legacy, destination: body.destination })).toThrow(ApiError);
});
test('existing Document Finish copies annotations while Demo rejects annotation/source-link fields',()=>{
 const marks=[{id:id(9),type:'box' as const,x:0,y:0,width:1,height:1,label:'Whole source'}];
 const document=proposal('document'), reviewed={...document,actions:document.actions.map(action=>({...action,annotations:marks,includeSourceLink:false}))};
 const parsed=existingCaptureFinishProposal(reviewed,destination('document'));
 expect(parsed.actions[0]!.annotations).toEqual(marks);expect(parsed.actions[0]!.annotations).not.toBe(marks);
 for(const kind of ['demo'] as const){
  const body=proposal(kind);
  for(const annotations of [[],[{id:id(9),type:'box',x:0,y:0,width:1,height:1,label:'Whole source'}]])
   rejects({...body,actions:body.actions.map(action=>({...action,annotations}))},destination(kind));
  rejects({...body,actions:body.actions.map(action=>({...action,includeSourceLink:false}))},destination(kind));
 }
});
