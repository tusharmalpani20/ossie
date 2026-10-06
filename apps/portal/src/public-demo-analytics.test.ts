import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, type DemoDraft } from '@ossie/shared';
import { PublicDemoAnalytics } from './public-demo-analytics';

const draft = () => buildCaptureDraft('demo', 'Play this saved Demo', '', [1, 2].map(number => ({
  assetId: createId(), width: 9, height: 7, instruction: `Screen ${number}`,
  altText: 'A reference screenshot', sourceUrl: null, click: { x: .5, y: .5 },
}))).canonical as DemoDraft;
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

test('public delivery serializes view, active Screen reach and explicit Finish without completing last-Screen reach', async () => {
  const source = draft(), screen = source.chapters[0]!.screens[1]!;
  const key = 'a'.repeat(64), sent: { path: string; init: RequestInit; body: unknown }[] = [];
  let confirm!: (response: Response) => void;
  const collector = new PublicDemoAnalytics('/api/public/links/team/project/reader', source, key, async (path, init) => {
    sent.push({ path, init, body: JSON.parse(init.body as string) });
    if (sent.length === 1) return new Promise(resolve => { confirm = resolve; });
    return new Response(null, { status: 204 });
  });
  collector.activate();
  collector.reached(screen.id);
  await flush();
  expect(sent.map(event => event.body)).toEqual([{ kind: 'view', visitKey: key }]);
  confirm(new Response(null, { status: 204 }));
  await flush();
  expect(sent.map(event => event.body)).toEqual([{ kind: 'view', visitKey: key }, { kind: 'reached', visitKey: key, screenId: screen.id }]);
  collector.finish(screen.id, screen.overlays[0]!.id);
  collector.finish(screen.id, screen.overlays[0]!.id);
  await flush();
  expect(sent.map(event => event.body)).toEqual([{ kind: 'view', visitKey: key },
    { kind: 'reached', visitKey: key, screenId: screen.id },
    { kind: 'finish', visitKey: key, screenId: screen.id, guideId: screen.overlays[0]!.id }]);
  expect(sent.every(event => event.path.endsWith('/analytics') && event.init.credentials === 'omit')).toBe(true);
  collector.dispose();
});

test('paused or foreign targets cannot queue events; non-Finish Guides cannot report completion', async () => {
  const source = draft(), first = source.chapters[0]!.screens[0]!, last = source.chapters[0]!.screens[1]!;
  const sent: unknown[] = [];
  const collector = new PublicDemoAnalytics('/api/public/links/team/project/reader', source, 'b'.repeat(64), async (_path, init) => {
    sent.push(JSON.parse(init.body as string)); return new Response(null, { status: 204 });
  });
  collector.reached(first.id);
  collector.activate();
  collector.reached(createId());
  collector.finish(first.id, first.overlays[0]!.id);
  collector.finish(last.id, last.overlays[0]!.id);
  await flush();
  expect(sent).toEqual([{ kind: 'view', visitKey: 'b'.repeat(64) }]);
  collector.pause();
  collector.reached(last.id);
  collector.activate();
  await flush();
  expect(sent).toHaveLength(1);
  collector.dispose();
});

test('ignored deadline abort retries the same event and rejects a late acknowledgement before advancing', async () => {
  const source = draft(), screen = source.chapters[0]!.screens[1]!, key = 'c'.repeat(64);
  const timers: { callback: () => void; delay: number; cancelled: boolean }[] = [];
  const sent: { init: RequestInit; body: unknown; resolve: (response: Response) => void }[] = [];
  const collector = new PublicDemoAnalytics('/api/public/links/team/project/reader', source, key,
    async (_path, init) => new Promise(resolve => { sent.push({ init, body: JSON.parse(init.body as string), resolve }); }),
    (callback, delay) => { const timer = { callback, delay, cancelled: false }; timers.push(timer); return () => { timer.cancelled = true; }; });
  collector.activate();
  collector.reached(screen.id);
  collector.finish(screen.id, screen.overlays[0]!.id);
  expect(sent).toHaveLength(1);
  timers.find(timer => timer.delay === 15000 && !timer.cancelled)!.callback();
  await flush();
  expect(sent[0]!.init.signal!.aborted).toBe(true);
  timers.find(timer => timer.delay === 1000 && !timer.cancelled)!.callback();
  expect(sent).toHaveLength(2);
  expect(sent[1]!.body).toEqual(sent[0]!.body);
  sent[0]!.resolve(new Response(null, { status: 204 }));
  await flush();
  expect(sent).toHaveLength(2);
  sent[1]!.resolve(new Response(null, { status: 204 }));
  await flush();
  expect(sent[2]!.body).toEqual({ kind: 'reached', visitKey: key, screenId: screen.id });
  sent[2]!.resolve(new Response(null, { status: 204 }));
  await flush();
  expect(sent[3]!.body).toEqual({ kind: 'finish', visitKey: key, screenId: screen.id, guideId: screen.overlays[0]!.id });
  collector.dispose();
  expect(sent[3]!.init.signal!.aborted).toBe(true);
  sent[3]!.resolve(new Response(null, { status: 204 }));
  await flush();
  expect(sent).toHaveLength(4);
});

test('terminal visit denial stops collection and paused unknown view resumes with the same key', async () => {
  const source = draft(), screen = source.chapters[0]!.screens[1]!, key = 'd'.repeat(64);
  const sent: { body: unknown; resolve: (response: Response) => void }[] = [];
  const collector = new PublicDemoAnalytics('/api/public/links/team/project/reader', source, key,
    async (_path, init) => new Promise(resolve => { sent.push({ body: JSON.parse(init.body as string), resolve }); }));
  collector.activate();
  collector.pause();
  collector.activate();
  collector.reached(screen.id);
  expect(sent).toHaveLength(2);
  expect(sent[1]!.body).toEqual(sent[0]!.body);
  sent[1]!.resolve(new Response(null, { status: 410 }));
  await flush();
  collector.activate();
  collector.reached(screen.id);
  collector.finish(screen.id, screen.overlays[0]!.id);
  sent[0]!.resolve(new Response(null, { status: 204 }));
  await flush();
  expect(sent).toHaveLength(2);
  collector.dispose();
});

test('Highlight-only Screen reach is recorded but passive Highlight cannot emit a Finish event', async () => {
  const source = draft(), screen = source.chapters[0]!.screens[1]!;
  screen.overlays = [{ id: createId(), type: 'highlight', title: 'Visual target', tooltip: '', rect: {x:.1,y:.2,width:.3,height:.4}, style:'outline', intensity:'low', color:'primary', enabled:true }];
  const sent: unknown[] = [], key = 'e'.repeat(64);
  const collector = new PublicDemoAnalytics('/api/public/links/team/project/reader', source, key, async (_path, init) => {
    sent.push(JSON.parse(init.body as string)); return new Response(null, {status:204});
  });
  collector.activate(); collector.reached(screen.id); await flush();
  collector.finish(screen.id, screen.overlays[0]!.id); await flush();
  expect(sent).toEqual([{kind:'view',visitKey:key},{kind:'reached',visitKey:key,screenId:screen.id}]);
  collector.dispose();
});

test('Text note content and safe body links never contribute a Finish action', async () => {
  const source = draft(), screen = source.chapters[0]!.screens[1]!, id = createId();
  screen.overlays = [{ id, type: 'text', title: 'Read before continuing', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Finish', marks: [{ type: 'link', attrs: { href: 'https://example.test/finish', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }] }] }] }, rect: { x: .1, y: .2, width: .3, height: .4 }, enabled: true }];
  const sent: unknown[] = [], key = 'f'.repeat(64);
  const collector = new PublicDemoAnalytics('/api/public/links/team/project/reader', source, key, async (_path, init) => { sent.push(JSON.parse(init.body as string)); return new Response(null, { status: 204 }); });
  try {
    collector.activate(); collector.reached(screen.id); await flush(); collector.finish(screen.id, id); await flush();
    expect(sent).toEqual([{ kind: 'view', visitKey: key }, { kind: 'reached', visitKey: key, screenId: screen.id }]);
  } finally { collector.dispose(); }
});
