import { expect, test } from 'bun:test';
import { canonicalDocumentExportProposal, DOCUMENT_EXPORT_MAX_RESPONSE_BYTES, type DocumentExportProposal } from '@ossie/shared';
import { DocumentExportController, type DocumentExportReview } from './document-export-controller';
const contentId = '01M42KX1W0NAFZ9ESV645KZS2X', projectId = '01M42KX1QWGDZ4426A3XNFS4BW';
const review: DocumentExportReview = { content: { id: contentId, projectId, title: 'Guide' }, draft: { source: { kind: 'draft', generation: 1, revision: 1, draftDigest: 'a'.repeat(64) }, title: 'Guide', savedAt: '2026-10-04T00:00:00.000Z' }, publication: null, publicationTheme: 'ossie-pop', publicationFontPair: 'ossie-pop', canExportDraft: true };
const proposal: DocumentExportProposal = { source: review.draft.source, format: 'html', publicationTheme: 'ossie-pop', publicationFontPair: 'ossie-pop', options: { includeContents: true, includeCaptions: true, includeSourceLinks: true, themeColors: true } };
const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
async function hash(bytes: Uint8Array | string) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', (typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes) as BufferSource))].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function receipt(requestId: string, overrides: Record<string, string> = {}, bytes: Uint8Array = zip, selected = proposal): Promise<Response> {
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': selected.format === 'pdf' ? 'application/pdf' : 'application/zip', 'Content-Length': String(bytes.byteLength), 'X-Ossie-Export-Request': requestId, 'X-Ossie-Export-Proposal': await hash(canonicalDocumentExportProposal(selected)), 'X-Ossie-Export-Sha256': await hash(bytes), 'X-Ossie-Export-Filename': `guide-unpublished-draft-${selected.format}.${selected.format === 'pdf' ? 'pdf' : 'zip'}`, ...overrides } });
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }
const pathId = (input: Parameters<typeof fetch>[0]) => String(input).split('/').at(-1)!;

test('prepare freezes one proposal/UUID before notification and only explicit fresh authorization returns output', async () => {
  const calls: string[] = []; let controller!: DocumentExportController; let reentered = false;
  controller = new DocumentExportController(contentId, projectId, () => {
    if (controller.view.phase === 'preparing' && !reentered) { reentered = true; void controller.prepare(proposal); }
  }, () => { throw Error('Unexpected loss'); }, async (input, init) => {
    calls.push(`${init?.method ?? 'GET'} ${input}`);
    return init?.method === 'POST' ? receipt(pathId(input)) : Response.json(review);
  });
  expect(await controller.loadReview()).toEqual(review);
  const artifact = await controller.prepare(proposal);
  expect(artifact?.bytes).toEqual(zip); expect(artifact?.proposal).toEqual(proposal);
  expect(controller.view.phase).toBe('ready'); expect(calls.filter(call => call.startsWith('POST'))).toHaveLength(1);
  expect(calls).toHaveLength(2);
  expect(await controller.authorizeDownload()).toBe(artifact); expect(calls).toHaveLength(3);
});

test('wrong metadata, digest, body and excessive declared bytes never become ready', async () => {
  const changes: Record<string, string>[] = [
    { 'X-Ossie-Export-Request': '00000000-0000-4000-8000-000000000000' },
    { 'X-Ossie-Export-Proposal': 'b'.repeat(64) }, { 'X-Ossie-Export-Sha256': 'b'.repeat(64) },
    { 'X-Ossie-Export-Filename': '../guide.zip' }, { 'X-Ossie-Export-Filename': 'guide-html.zip' },
    { 'Content-Type': 'text/html' }, { 'Content-Length': String(DOCUMENT_EXPORT_MAX_RESPONSE_BYTES + 1) }, { 'Content-Length': '9' },
  ];
  for (const change of changes) {
    const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async (input, init) => init?.method === 'POST' ? receipt(pathId(input), change) : Response.json(review));
    await controller.loadReview(); expect(await controller.prepare(proposal)).toBeNull(); expect(controller.view.artifact).toBeNull(); expect(controller.view.phase).toBe('error');
  }
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async (input, init) => init?.method === 'POST' ? receipt(pathId(input), {}, new Uint8Array([1, 2, 3, 4])) : Response.json(review));
  await controller.loadReview(); expect(await controller.prepare(proposal)).toBeNull();
});

test('untrusted receipt headers cancel the unread binary stream', async () => {
  let cancelled = false;
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async (_input, init) => {
    if (init?.method !== 'POST') return Response.json(review);
    return new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { 'Content-Type': 'application/zip' } });
  });
  await controller.loadReview(); expect(await controller.prepare(proposal)).toBeNull(); expect(cancelled).toBe(true);
});

test('review rejects wrong scope, foreign fields and invalid source timestamps before preparation', async () => {
  for (const raw of [{ ...review, publicationFontPair: 'uploaded' }, { ...review, publicationFontPair: undefined }, { ...review, content: { ...review.content, projectId: contentId } }, { ...review, extra: true }, { ...review, draft: { ...review.draft, savedAt: 'today' } }, { ...review, draft: { ...review.draft, source: { ...review.draft.source, revision: 0 } } }]) {
    const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async () => Response.json(raw));
    expect(await controller.loadReview()).toBeNull(); expect(await controller.prepare(proposal)).toBeNull();
  }
});

test('font-only review changes reject mismatched Prepare but preserve authorized prepared bytes', async () => {
  let currentReview = review, posts = 0;
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async (input, init) => {
    if (init?.method !== 'POST') return Response.json(currentReview);
    posts++; return receipt(pathId(input));
  });
  await controller.loadReview();
  expect(await controller.prepare({ ...proposal, publicationFontPair: 'atelier' })).toBeNull();
  expect(posts).toBe(0);
  await controller.loadReview();
  const artifact = await controller.prepare(proposal);
  expect(artifact).not.toBeNull();
  currentReview = { ...review, publicationFontPair: 'atelier' };
  expect(await controller.authorizeDownload()).toBe(artifact);
  expect(artifact?.bytes).toEqual(zip);
  expect(artifact?.proposal.publicationFontPair).toBe('ossie-pop');
  expect(controller.view.review?.publicationFontPair).toBe('atelier');
});

test('cancel and disposal ignore late responses including late denial', async () => {
  const response = deferred<Response>(); let lost = 0, notifications = 0;
  const controller = new DocumentExportController(contentId, projectId, () => { notifications++; }, () => { lost++; }, async (_input, init) => init?.method === 'POST' ? response.promise : Response.json(review));
  await controller.loadReview(); const pending = controller.prepare(proposal); controller.cancel();
  response.resolve(new Response(null, { status: 401 })); await pending;
  expect(lost).toBe(0); expect(controller.view.artifact).toBeNull(); expect(controller.view.phase).toBe('idle');
  const late = deferred<Response>(); const disposed = new DocumentExportController(contentId, projectId, () => { notifications++; }, () => { lost++; }, async () => late.promise);
  const loading = disposed.loadReview(); disposed.dispose(); const before = notifications; late.resolve(Response.json(review)); await loading;
  expect(notifications).toBe(before); expect(disposed.view.review).toBeNull();
});

test('fresh download denial clears output and context, while transient failures retain exact bytes', async () => {
  let mode = 'ok', lost = 0;
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => { lost++; }, async (input, init) => {
    if (init?.method === 'POST') return receipt(pathId(input));
    return mode === 'ok' ? Response.json(review) : new Response(null, { status: mode === 'transient' ? 503 : 404 });
  });
  await controller.loadReview(); const artifact = await controller.prepare(proposal);
  mode = 'transient'; expect(await controller.authorizeDownload()).toBeNull(); expect(controller.view.artifact).toBe(artifact);
  mode = 'denied'; expect(await controller.authorizeDownload()).toBeNull(); expect(controller.view.artifact).toBeNull(); expect(controller.view.review).toBeNull(); expect(lost).toBe(1);
});

test('selected-source 404 rechecks authority and does not misreport full access loss', async () => {
  let lost = 0, calls = 0;
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => { lost++; }, async (_input, init) => { calls++; return init?.method === 'POST' ? new Response(null, { status: 404 }) : Response.json(review); });
  await controller.loadReview(); expect(await controller.prepare(proposal)).toBeNull(); expect(calls).toBe(3); expect(lost).toBe(0); expect(controller.view.review).toEqual(review);
});

test('caller mutation cannot change the frozen prepared bytes proposal and newer saved content does not retarget download', async () => {
  let nextReview = review; const bodies: string[] = [];
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async (input, init) => {
    if (init?.method !== 'POST') return Response.json(nextReview);
    bodies.push(String(init.body)); return receipt(pathId(input));
  });
  await controller.loadReview();
  const mutable = structuredClone(proposal), pending = controller.prepare(mutable);
  mutable.options.includeContents = false; mutable.source = { ...review.draft.source, revision: 99 };
  const artifact = await pending;
  expect(bodies).toEqual([canonicalDocumentExportProposal(proposal)]); expect(artifact?.proposal).toEqual(proposal);
  nextReview = { ...review, publicationTheme: 'atelier', draft: { ...review.draft, source: { ...review.draft.source, revision: 2 } } };
  expect(await controller.authorizeDownload()).toBe(artifact); expect(artifact?.proposal.source).toEqual(review.draft.source);
});

test('loss of Draft export authority denies delivery without falsely clearing readable private context', async () => {
  let exportable = true, lost = 0;
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => { lost++; }, async (input, init) =>
    init?.method === 'POST' ? receipt(pathId(input)) : Response.json({ ...review, canExportDraft: exportable }));
  await controller.loadReview(); const artifact = await controller.prepare(proposal); exportable = false;
  expect(await controller.authorizeDownload()).toBeNull(); expect(controller.view.artifact).toBe(artifact);
  expect(controller.view.review?.canExportDraft).toBe(false); expect(lost).toBe(0); expect(controller.view.error).toContain('Draft');
});

test('Markdown freezes its format before observers reenter and ignores later caller format changes', async () => {
  const markdown: DocumentExportProposal = { ...proposal, format: 'markdown' };
  const mutable = structuredClone(markdown); let controller!: DocumentExportController, reentered = false; const bodies: string[] = [];
  controller = new DocumentExportController(contentId, projectId, () => {
    if (controller.view.phase === 'preparing' && !reentered) { reentered = true; void controller.prepare(proposal); }
  }, () => {}, async (input, init) => {
    if (init?.method !== 'POST') return Response.json(review);
    bodies.push(String(init.body)); return receipt(pathId(input), {}, zip, markdown);
  });
  await controller.loadReview(); const pending = controller.prepare(mutable); mutable.format = 'html';
  const artifact = await pending;
  expect(artifact?.proposal.format).toBe('markdown'); expect(artifact?.filename).toBe('guide-unpublished-draft-markdown.zip');
  expect(bodies).toEqual([canonicalDocumentExportProposal(markdown)]); expect(await controller.authorizeDownload()).toBe(artifact);
});

test('ZIP filename must match the frozen format even when its proposal and bytes digests are correct', async () => {
  for (const [format, filename] of [['html', 'guide-unpublished-draft-markdown.zip'], ['markdown', 'guide-unpublished-draft-html.zip'], ['markdown', 'guide-markdown.zip']] as const) {
    const selected: DocumentExportProposal = { ...proposal, format };
    const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async (input, init) =>
      init?.method === 'POST' ? receipt(pathId(input), { 'X-Ossie-Export-Filename': filename }, zip, selected) : Response.json(review));
    await controller.loadReview(); expect(await controller.prepare(selected)).toBeNull(); expect(controller.view.artifact).toBeNull();
  }
});

test('a changed configuration after failed preparation succeeds only after a fresh source review', async () => {
  let posts = 0, reviews = 0;
  const markdown: DocumentExportProposal = { ...proposal, format: 'markdown' };
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async (input, init) => {
    if (init?.method !== 'POST') { reviews++; return Response.json(review); }
    posts++;
    return posts === 1 ? Response.json({ error: 'The saved source changed. Review it again.' }, { status: 409 }) : receipt(pathId(input), {}, zip, markdown);
  });
  await controller.loadReview(); expect(await controller.prepare(proposal)).toBeNull();
  controller.cancel();
  expect(await controller.prepare(markdown)).toBeNull(); expect(posts).toBe(1);
  expect(await controller.loadReview()).toEqual(review);
  expect((await controller.prepare(markdown))?.proposal.format).toBe('markdown');
  expect(posts).toBe(2); expect(reviews).toBe(2);
});

const pdfProposal: DocumentExportProposal & { format: 'pdf' } = { ...proposal, format: 'pdf', pdf: { pageSize: 'a4', orientation: 'portrait', includeCover: true, printBackground: true, imageQuality: 'original' } };
const pdfBytes = new TextEncoder().encode('%PDF-1.7\nsynthetic checked bytes');
test('PDF print settings freeze before observers reenter and its complete receipt is available only through explicit authorization', async () => {
  let controller!: DocumentExportController, reentered = false; const bodies: string[] = [];
  controller = new DocumentExportController(contentId, projectId, () => {
    if (controller.view.phase === 'preparing' && !reentered) { reentered = true; void controller.prepare(proposal); }
  }, () => {}, async (input, init) => {
    if (init?.method !== 'POST') return Response.json(review);
    bodies.push(String(init.body)); return receipt(pathId(input), {}, pdfBytes, pdfProposal);
  });
  await controller.loadReview(); const mutable = structuredClone(pdfProposal), pending = controller.prepare(mutable);
  mutable.pdf.orientation = 'landscape';
  const artifact = await pending;
  expect(artifact?.bytes).toEqual(pdfBytes); expect(artifact?.filename).toBe('guide-unpublished-draft-pdf.pdf');
  expect(artifact?.proposal).toEqual(pdfProposal); expect(Object.isFrozen((artifact?.proposal as unknown as { pdf: object })?.pdf)).toBe(true);
  expect(bodies).toEqual([canonicalDocumentExportProposal(pdfProposal)]); expect(await controller.authorizeDownload()).toBe(artifact);
});

test('PDF and ZIP receipts reject cross-format filenames, MIME and body signatures despite correct integrity digests', async () => {
  const cases: [DocumentExportProposal, Record<string, string>, Uint8Array][] = [
    [pdfProposal, { 'X-Ossie-Export-Filename': 'guide-unpublished-draft-html.zip' }, pdfBytes],
    [pdfProposal, { 'Content-Type': 'application/zip' }, pdfBytes], [pdfProposal, {}, zip],
    [proposal, { 'X-Ossie-Export-Filename': 'guide-unpublished-draft-pdf.pdf' }, zip], [proposal, {}, pdfBytes],
  ];
  for (const [selected, headers, bytes] of cases) {
    const controller = new DocumentExportController(contentId, projectId, () => {}, () => {}, async (input, init) =>
      init?.method === 'POST' ? receipt(pathId(input), headers, bytes, selected) : Response.json(review));
    await controller.loadReview(); expect(await controller.prepare(selected)).toBeNull(); expect(controller.view.artifact).toBeNull();
  }
});

test('pausing an inactive Export tab preserves confirmed output but requires a fresh review and download authority', async () => {
  let posts = 0, reads = 0, mode = 'ok', lost = 0;
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => { lost++; }, async (input, init) => {
    if (init?.method === 'POST') { posts++; return receipt(pathId(input)); }
    reads++;
    return mode === 'ok' ? Response.json(review) : new Response(null, { status: 404 });
  });
  await controller.loadReview();
  const artifact = await controller.prepare(proposal);
  expect(artifact).not.toBeNull();
  controller.pause();
  expect(controller.view.artifact).toBe(artifact);
  expect(controller.view.phase).toBe('ready');
  expect(await controller.prepare(proposal)).toBeNull();
  expect(posts).toBe(1); expect(reads).toBe(1);
  expect(await controller.loadReview()).toEqual(review);
  expect(controller.view.artifact).toBe(artifact);
  expect(await controller.authorizeDownload()).toBe(artifact);
  expect(reads).toBe(3);
  expect(artifact?.bytes).toEqual(zip); expect(artifact?.proposal).toEqual(proposal);
  expect(artifact?.filename).toBe('guide-unpublished-draft-html.zip');
  controller.pause(); controller.cancel(); expect(controller.view.artifact).toBeNull();
  await controller.loadReview(); await controller.prepare(proposal);
  controller.pause(); mode = 'denied';
  expect(await controller.authorizeDownload()).toBeNull();
  expect(controller.view.artifact).toBeNull(); expect(controller.view.review).toBeNull(); expect(lost).toBe(1);
});

test('pause aborts unfinished preparation and download checks; late success or denial cannot deliver or restore state', async () => {
  const postEntered = deferred<void>(), latePost = deferred<Response>();
  let postId = '', signal: AbortSignal | null | undefined, lost = 0;
  const controller = new DocumentExportController(contentId, projectId, () => {}, () => { lost++; }, async (input, init) => {
    if (init?.method !== 'POST') return Response.json(review);
    postId = pathId(input); signal = init.signal; postEntered.resolve(); return latePost.promise;
  });
  await controller.loadReview(); const preparing = controller.prepare(proposal); await postEntered.promise;
  controller.pause(); expect(signal?.aborted).toBe(true);
  expect(controller.view.artifact).toBeNull(); expect(controller.view.phase).toBe('idle');
  latePost.resolve(await receipt(postId)); expect(await preparing).toBeNull(); expect(controller.view.artifact).toBeNull();
  const checkEntered = deferred<void>(), lateCheck = deferred<Response>(); let checks = false;
  const ready = new DocumentExportController(contentId, projectId, () => {}, () => { lost++; }, async (input, init) => {
    if (init?.method === 'POST') return receipt(pathId(input));
    if (!checks) return Response.json(review);
    signal = init?.signal; checkEntered.resolve(); return lateCheck.promise;
  });
  await ready.loadReview(); const artifact = await ready.prepare(proposal); checks = true;
  const checking = ready.authorizeDownload(); await checkEntered.promise; ready.pause();
  expect(signal?.aborted).toBe(true); expect(ready.view.artifact).toBe(artifact); expect(ready.view.phase).toBe('ready');
  let bodyCancelled = false;
  lateCheck.resolve(new Response(new ReadableStream({ cancel() { bodyCancelled = true; } }), { status: 401 }));
  expect(await checking).toBeNull(); expect(bodyCancelled).toBe(true);
  expect(lost).toBe(0); expect(ready.view.artifact).toBe(artifact);
  ready.dispose(); expect(ready.view.artifact).toBeNull(); expect(ready.view.review).toBeNull();
});
