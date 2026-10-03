import { expect, test } from 'bun:test';
import { canonicalDemoScreenProposal, type DemoScreenProposal } from './demo-screen-operations';

const contentId = '00000000000000000000000001', chapterId = '00000000000000000000000002', screenId = '00000000000000000000000003';
const placement = { chapterId, previousScreenId: null, nextScreenId: null };
const forward = { contentId, generation: 1, action: 'duplicate' as const, screenId, screen: null, placement, expectedRevision: 7, sourceOperationId: null, expectedOperationId: null };
test('duplicate source proposal uses the original exact nine canonical fields without accepting a replacement payload', () => {
  expect(canonicalDemoScreenProposal(forward)).toBe('{"contentId":"00000000000000000000000001","generation":1,"action":"duplicate","screenId":"00000000000000000000000003","screen":null,"placement":{"chapterId":"00000000000000000000000002","previousScreenId":null,"nextScreenId":null},"expectedRevision":7,"sourceOperationId":null,"expectedOperationId":null}');
  for (const patch of [{ screenId: null }, { screen: { title: 'Client replacement', assetId: screenId, altText: 'Image' } }, { expectedRevision: null }, { sourceOperationId: '00000000-0000-0000-0000-000000000000' }, { duplicateSource: {} }])
    expect(() => canonicalDemoScreenProposal({ ...forward, ...patch } as Parameters<typeof canonicalDemoScreenProposal>[0])).toThrow();
});
test('existing delete and create canonical proposal bytes remain unchanged', () => {
  expect(canonicalDemoScreenProposal({ ...forward, action: 'delete' })).toBe('{"contentId":"00000000000000000000000001","generation":1,"action":"delete","screenId":"00000000000000000000000003","screen":null,"placement":{"chapterId":"00000000000000000000000002","previousScreenId":null,"nextScreenId":null},"expectedRevision":7,"sourceOperationId":null,"expectedOperationId":null}');
  const value: DemoScreenProposal & { contentId: string } = { ...forward, action: 'create', screenId: null, screen: { assetId: screenId, title: ' Screen ', altText: ' Image ' } };
  expect(canonicalDemoScreenProposal(value)).toBe('{"contentId":"00000000000000000000000001","generation":1,"action":"create","screenId":null,"screen":{"assetId":"00000000000000000000000003","title":"Screen","altText":"Image"},"placement":{"chapterId":"00000000000000000000000002","previousScreenId":null,"nextScreenId":null},"expectedRevision":7,"sourceOperationId":null,"expectedOperationId":null}');
});
