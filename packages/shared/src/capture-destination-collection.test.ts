import { expect, test } from 'bun:test';
import { validateCaptureDestinationCollection, type CaptureDestinationCollectionQuery, type CaptureDestinationContent } from './capture-destination-collection';
const id = (n: number) => `01K6M000000000000000000${String(n).padStart(3,'0')}`;
const query: CaptureDestinationCollectionQuery = { projectId: id(1), kind: 'document', q: '', page: 1, pageSize: 25 };
const item = (n = 2): CaptureDestinationContent => ({ id: id(n), projectId: query.projectId, kind: 'document', title: '  Check article references  ', generation: 1, revision: 4 });
const page = () => ({ items: [item()], total: 1, totalAll: 1, page: 1, pageSize: 25 as const });

test('destination pages copy bounded same-Project same-kind records and preserve native titles', () => {
  for (const kind of ['document','demo'] as const) {
    const input = { ...page(), items: [{ ...item(), kind }] }, parsed = validateCaptureDestinationCollection(input, { ...query, kind });
    expect(parsed).toEqual(input); expect(parsed).not.toBe(input); expect(parsed?.items).not.toBe(input.items);
    expect(parsed?.items[0]).not.toBe(input.items[0]); expect(parsed?.items[0]?.title).toBe('  Check article references  ');
    input.items[0]!.title = 'Changed'; expect(parsed?.items[0]?.title).toBe('  Check article references  ');
  }
});
test('successful empty and literal no-match remain distinct; requested pages clamp to the last actual page', () => {
  const empty = { items: [], total: 0, totalAll: 0, page: 1, pageSize: 25 as const };
  expect(validateCaptureDestinationCollection(empty, { ...query, page: 10 })).toEqual(empty);
  const noMatch = { ...empty, totalAll: 3 };
  expect(validateCaptureDestinationCollection(noMatch, { ...query, q: '%_literal' })).toEqual(noMatch);
  expect(validateCaptureDestinationCollection(noMatch, query)).toBeNull();
  const last = { items: [item()], total: 26, totalAll: 26, page: 2, pageSize: 25 as const };
  expect(validateCaptureDestinationCollection(last, { ...query, page: 5 })).toEqual(last);
  expect(validateCaptureDestinationCollection(last, query)).toBeNull();
});
test('malformed counts, wrong scope/kind, extra private fields and incomplete rows cannot become empty or eligible results', () => {
  const base = page();
  for (const bad of [null, [], {}, { ...base, total: -1 }, { ...base, total: 2 }, { ...base, total: 1.5 },
    { ...base, totalAll: 0 }, { ...base, page: 2 }, { ...base, pageSize: 50 }, { ...base, summary: 'Private prose' }, { ...base, items: [] }])
    expect(validateCaptureDestinationCollection(bad, query)).toBeNull();
  for (const bad of [{ ...item(), id: '../foreign' }, { ...item(), projectId: id(9) }, { ...item(), kind: 'demo' },
    { ...item(), title: ' ' }, { ...item(), title: 'x'.repeat(256) }, { ...item(), title: 'x\0y' },
    { ...item(), generation: 0 }, { ...item(), revision: 1.2 }, { ...item(), revision: 1000000001 },
    { ...item(), credential: 'Must not reach UI' }, { ...item(), summary: 'Must not reach UI' }, { id: id(2) }])
    expect(validateCaptureDestinationCollection({ ...base, items: [bad] }, query)).toBeNull();
  expect(validateCaptureDestinationCollection({ ...base, items: [item(), item()], total: 2, totalAll: 2 }, query)).toBeNull();
});
test('100 maximally escaped titles fit the existing 256KiB broker envelope; overlong or mismatched pages reject', () => {
  const items = Array.from({ length: 100 }, (_, n) => ({ ...item(n + 2), title: '\u0001'.repeat(255) }));
  const full = { items, total: 100, totalAll: 100, page: 1, pageSize: 100 as const };
  expect(validateCaptureDestinationCollection(full, { ...query, pageSize: 100 })).toEqual(full);
  expect(new TextEncoder().encode(JSON.stringify(full)).byteLength).toBeLessThan(262144);
  expect(validateCaptureDestinationCollection({ ...full, items: [...items, item(200)], total: 101, totalAll: 101 }, { ...query, pageSize: 100 })).toBeNull();
});
