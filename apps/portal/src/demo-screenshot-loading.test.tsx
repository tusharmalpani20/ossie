import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildCaptureDraft, createId, type DemoDraft, type DemoScreenshotScreen } from '@ossie/shared';
import { DemoScreenStage } from './DemoScreenStage';
const draft = buildCaptureDraft('demo', 'Synthetic screenshot', '', [{ assetId: createId(), width: 800, height: 500, instruction: 'Continue', altText: 'Synthetic screenshot', sourceUrl: null, click: { x: .2, y: .4 } }]).canonical as DemoDraft;
const screen = draft.chapters[0]!.screens[0]! as DemoScreenshotScreen;
test('public initial screenshot loading has one visible named status and reserves exact saved geometry without content', () => {
    const html = renderToStaticMarkup(<DemoScreenStage publicMediaBase="/api/public/links/synthetic-org/synthetic-project/synthetic-link/media" screen={screen} resetKey="initial" onFailure={async () => false}/>);
    expect(html).toContain('>Loading screenshot…</p>');
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain('aria-labelledby=');
    expect(html).toContain('aspect-ratio:800 / 500');
    expect(html).toContain('reading-loading-screenshot');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<button');
});
test('private editor loading retains its existing scope and does not add public loading chrome', () => {
    const html = renderToStaticMarkup(<DemoScreenStage projectId={createId()} screen={screen} resetKey="private" onFailure={async () => false}/>);
    expect(html).toContain('aria-label="Loading Screen screenshot"');
    expect(html).not.toContain('demo-screenshot-status');
});
