import { expect, test } from 'bun:test';
import { documentAttachmentRoutes } from './document-attachment-routes';
const id = '01K6M000000000000000000001', uuid = 'abcd1234-5678-90ab-cdef-1234567890ab';
const path = `https://ossie.example/api/contents/${id}/steps/${id}/attachment-review?generation=1&attachmentAssetId=${id}`;
const auth = { user_id: id } as never;
test('capture review preserves ordinary required keys and rejects extra, repeated or malformed operation selectors', async () => {
  for (const suffix of ['&captureOperationId=bad', '&captureOperationId=', `&captureOperationId=${uuid}&captureOperationId=${uuid}`, '&origin=https://foreign.example'])
    await expect(documentAttachmentRoutes(new Request(path + suffix), auth)).rejects.toMatchObject({ status: 422 });
  await expect(documentAttachmentRoutes(new Request(path.replace('generation=1&', '') + '&captureOperationId=' + uuid), auth)).rejects.toMatchObject({ status: 422 });
  await expect(documentAttachmentRoutes(new Request(path + '&generation=1'), auth)).rejects.toMatchObject({ status: 422 });
});
test('valid optional selector is passed only to the existing cookie attachment review service', async () => {
  const calls: unknown[][] = [];
  const service = { moveRequest: async (_auth: unknown, _id: unknown, work: () => unknown) => work(),
    reviewAttachment: async (...args: unknown[]) => { calls.push(args); return { reviewed: true }; } } as never;
  for (const selector of [undefined, uuid]) {
    const response = await documentAttachmentRoutes(new Request(path + (selector ? '&captureOperationId=' + selector : '')), auth, service);
    expect(response?.status).toBe(200); expect(response?.headers.get('cache-control')).toBe('no-store');
    expect(calls.at(-1)).toEqual([auth, id, id, 1, id, selector]);
  }
});
