import { expect, test } from 'bun:test';
import { canonicalDocumentStepProposal } from './document-step-operations';
import { canonicalDocumentTextProposal } from './document-text-operations';
import { canonicalDocumentCalloutProposal } from './document-callout-operations';
import { canonicalDocumentHeaderProposal } from './document-header-operations';
import { canonicalDocumentDividerProposal } from './document-divider-operations';
import { canonicalDocumentGifProposal } from './document-gif-operations';

const sourceId = '01ARZ3NDEKTSV4RRFFQ69G5FAV', contentId = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
const placement = { sectionId: '01ARZ3NDEKTSV4RRFFQ69G5FAX', previousBlockId: null, nextBlockId: sourceId };
const operationId = '01234567-89ab-cdef-0123-456789abcdef';
type Proposal = Record<string, unknown>;
const families = [
  { name: 'Step', canonical: (p: Proposal) => canonicalDocumentStepProposal(p as never), id: 'stepId', fields: { title: null } },
  { name: 'Text', canonical: (p: Proposal) => canonicalDocumentTextProposal(p as never), id: 'blockId', fields: {}, modern: true },
  { name: 'Tip', canonical: (p: Proposal) => canonicalDocumentCalloutProposal(p as never), id: 'blockId', fields: { calloutType: 'tip' } },
  { name: 'Alert', canonical: (p: Proposal) => canonicalDocumentCalloutProposal(p as never), id: 'blockId', fields: { calloutType: 'alert' } },
  { name: 'Header', canonical: (p: Proposal) => canonicalDocumentHeaderProposal(p as never), id: 'headerId', fields: { title: null } },
  { name: 'Divider', canonical: (p: Proposal) => canonicalDocumentDividerProposal(p as never), id: 'dividerId', fields: {} },
  { name: 'GIF', canonical: (p: Proposal) => canonicalDocumentGifProposal(p as never), id: 'gifId', fields: { gif: null } },
];
function proposal(f: typeof families[number], action = 'duplicate'): Proposal {
  return { ...(!f.modern ? { contentId } : {}), generation: 3, action, [f.id]: sourceId, ...f.fields,
    placement, expectedRevision: 7, sourceOperationId: null, expectedOperationId: null };
}
for (const f of families) {
  test(`${f.name} duplicate preserves exact proposal keys and uses its existing ID field for the source`, () => {
    const input = proposal(f);
    expect(f.canonical(input)).toBe(JSON.stringify(input));
    expect(f.canonical({ ...input, placement: { nextBlockId: sourceId, previousBlockId: null, sectionId: placement.sectionId } })).toBe(JSON.stringify(input));
  });
  test(`${f.name} duplicate rejects stale-history grammar, caller copy payload and malformed exact shapes`, () => {
    const input = proposal(f), missing = { ...input }; delete missing.expectedOperationId;
    const bad = [missing, { ...input, [f.id]: null }, { ...input, [f.id]: 'invalid' },
      { ...input, expectedRevision: null }, { ...input, expectedRevision: 0 }, { ...input, expectedRevision: 1.5 },
      { ...input, sourceOperationId: operationId }, { ...input, expectedOperationId: operationId },
      { ...input, duplicateSource: { blockId: sourceId, blockDigest: 'digest', annotationIds: [] } },
      { ...input, newBlockId: sourceId }, { ...input, annotationIds: [] },
      { ...input, placement: { ...placement, unknown: true } }, { ...input, generation: 0 }];
    if ('title' in f.fields) bad.push({ ...input, title: 'Replacement title' }, { ...input, title: undefined });
    if ('gif' in f.fields) bad.push({ ...input, gif: { assetId: sourceId, altText: 'Replacement image' } }, { ...input, gif: undefined });
    if ('calloutType' in f.fields) {
      const missingType = { ...input }; delete missingType.calloutType;
      bad.push(missingType, { ...input, calloutType: 'text' });
    }
    if (f.modern) bad.push({ ...input, contentId }, { ...input, body: { type: 'doc', content: [] } });
    for (const value of bad) expect(() => f.canonical(value)).toThrow();
  });
  test(`${f.name} existing create/delete/remove/restore canonical bytes remain unchanged`, () => {
    const create = { ...proposal(f, 'create'), [f.id]: null };
    if ('title' in f.fields) create.title = 'Saved title';
    if ('gif' in f.fields) create.gif = { assetId: contentId, altText: 'Saved GIF' };
    expect(f.canonical(create)).toBe(JSON.stringify(create));
    const deletion = proposal(f, 'delete'); expect(f.canonical(deletion)).toBe(JSON.stringify(deletion));
    for (const action of ['remove', 'restore']) {
      const inverse = { ...proposal(f, action), expectedRevision: null, sourceOperationId: operationId, expectedOperationId: operationId };
      expect(f.canonical(inverse)).toBe(JSON.stringify(inverse));
      expect(() => f.canonical({ ...inverse, duplicateSource: { blockId: sourceId, blockDigest: 'digest', annotationIds: [] } })).toThrow();
    }
  });
}
