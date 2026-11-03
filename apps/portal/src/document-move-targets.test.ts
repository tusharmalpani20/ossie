import { expect, test } from 'bun:test';
import { buildBlankDraft, type DocumentDraft } from '@ossie/shared';
import { adjacentBlockMove, adjacentSectionMove } from './document-move-targets';
const ids: Record<string, string> = Object.fromEntries(
  ['a','b','c','a1','a2','a3','b1','b2','b3','c1','c2','c3'].map((name, index) => [name, String(index + 1).padStart(26, '0')]),
);
function draft() {
  const value = buildBlankDraft('document', 'Guide', '').canonical as DocumentDraft;
  value.sections = ['a', 'b', 'c'].map(id => ({ id:ids[id], title: id, blocks: ['1','2','3'].map(n => ({id:ids[id+n]!,type:'divider' as const})) }));
  return value;
}
test('adjacent block moves use source-excluded neighbors and stop at Section boundaries', () => {
  const value = draft(), before = structuredClone(value);
  expect(adjacentBlockMove(value,ids.a2,-1)).toEqual({blockId:ids.a2,source:{sectionId:ids.a,previousBlockId:ids.a1,nextBlockId:ids.a3},destination:{sectionId:ids.a,previousBlockId:null,nextBlockId:ids.a1}});
  expect(adjacentBlockMove(value,ids.a2,1)?.destination).toEqual({sectionId:ids.a,previousBlockId:ids.a3,nextBlockId:null});
  expect(adjacentBlockMove(value,ids.a1,-1)).toBeNull();
  expect(adjacentBlockMove(value,ids.a3,1)).toBeNull();
  expect(adjacentBlockMove(value,'missing',1)).toBeNull();
  expect(value).toEqual(before);
});
test('adjacent Section moves preserve whole units and exact neighbors', () => {
  const value = draft(), before = structuredClone(value);
  expect(adjacentSectionMove(value,ids.b,-1)).toEqual({sectionId:ids.b,source:{previousSectionId:ids.a,nextSectionId:ids.c},destination:{previousSectionId:null,nextSectionId:ids.a}});
  expect(adjacentSectionMove(value,ids.b,1)?.destination).toEqual({previousSectionId:ids.c,nextSectionId:null});
  expect(adjacentSectionMove(value,ids.a,-1)).toBeNull();
  expect(adjacentSectionMove(value,ids.c,1)).toBeNull();
  expect(adjacentSectionMove(value,'missing',1)).toBeNull();
  expect(value).toEqual(before);
});
