import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, type DemoDraft, type DemoTextNote } from '@ossie/shared';
import { validateDemoPublicationDraft } from './demo-publication-response';
function fixture() {
    const draft = buildCaptureDraft('demo', 'Explain the workspace', '', [{ assetId: createId(), width: 1200, height: 750, instruction: 'Open workspace', altText: 'Workspace', sourceUrl: null, click: { x: .5, y: .5 } }]).canonical as DemoDraft;
    const note: DemoTextNote = { id: createId(), type: 'text', title: ' Caption 🐙 ', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '<script>literal text</script>', marks: [{ type: 'bold' }, { type: 'link', attrs: { href: 'https://example.test/review', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }] }] }] }, rect: { x: .1, y: .2, width: .3, height: .4 }, enabled: true };
    requireScreenshot(draft.chapters[0]!.screens[0]!).overlays.push(note); return { draft, note };
}
test('publication response confirms literal rich Text notes without Guide action fields', () => {
    const { draft, note } = fixture(), literal = structuredClone(draft);
    expect(() => validateDemoPublicationDraft(draft)).not.toThrow();
    expect(draft).toEqual(literal); expect(note.title).toBe(' Caption 🐙 ');
});
test('publication response rejects extra action fields and unsafe or noncanonical Text note body', () => {
    const mutations: ((note: DemoTextNote) => void)[] = [
        note => Object.assign(note, { destination: { type: 'finish' } }), note => Object.assign(note, { accessibleText: 'Hidden replacement' }),
        note => { note.body = { type: 'doc', content: [] }; }, note => Object.assign(note.body.content[0]!, { onclick: 'bad' }),
        note => { note.title = ' '; }, note => { note.rect.width = 0; },
        note => { note.body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Unsafe', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }] }] }] }; },
    ];
    for (const mutate of mutations) { const { draft, note } = fixture(); mutate(note); expect(() => validateDemoPublicationDraft(draft)).toThrow(); }
});
