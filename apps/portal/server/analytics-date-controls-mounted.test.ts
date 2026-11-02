import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import { portalShellHeaders } from './portal-shell-headers';
import { runFreshSourceProcess } from './fresh-source-process';
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const themes = ['ossie-pop', 'confetti', 'midnight-signal', 'citrus-field', 'atelier', 'quiet-current'];
const session = `ossie-analytics-dates-${crypto.randomUUID().slice(0, 8)}`;
let root: string, evidence: string, fixture: ReturnType<typeof createHttpFixture>, server: ReturnType<typeof Bun.serve>, owner: any, org: string, project: any, started = false;
const measurements: any[] = [];
let responseMode: 'ready' | 'held' | 'failed' = 'ready', release: (() => void) | undefined;
const requests: string[] = [];
async function browser(...args: string[]) { started = true; const r = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'), env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30000, maxBytes: 1024 * 1024 }); if (r.exit)
    throw Error(args.join(' ') + ' ' + (r.stderr || r.stdout)); return r.stdout.trim(); }
async function customDates() {
    await browser('wait', '--fn', `document.querySelector('.project-document-analytics')?.getAttribute('aria-busy')==='false'`);
    if (await ev(`!!document.querySelector('input[type=date]')`)) return;
    await browser('snapshot', '-i');
    await browser('find', 'role', 'combobox', 'click', '--name', 'Period (UTC)', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[role=option]')`);
    await browser('snapshot', '-i');
    await browser('find', 'role', 'option', 'click', '--name', 'Custom', '--exact');
    await browser('wait', 'input[type="date"]');
}
async function ev(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
beforeAll(async () => {
    if (!enabled)
        return;
    root = await mkdtemp('/tmp/ossie-analytics-dates-');
    evidence = await mkdtemp('/tmp/ossie-analytics-date-evidence-');
    await mkdir(root + '/media', { mode: 0o700 });
    fixture = createHttpFixture({ storageRoot: root + '/media' }, { schemaPrefix: 'ossie_analytics_dates' });
    await fixture.setup();
    owner = await fixture.signup('dates-owner');
    org = await fixture.organization(owner.client, 'dates-org');
    project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client, { name: 'Analytics Project', slug: 'analytics-project' })).data.project;
    const dist = resolve('apps/portal/dist');
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) { const u = new URL(req.url); if (u.pathname === '/__auth')
            return new Response('Synthetic session installed.', { headers: { 'Set-Cookie': `${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } }); if (u.pathname === `/api/projects/${project.id}/analytics`) {
            requests.push(u.search);
            if (responseMode === 'held')
                await new Promise<void>(resolve => { release = resolve; });
            if (responseMode === 'failed')
                return Response.json({ error: 'Synthetic analytics read failure' }, { status: 503 });
        } if (u.pathname.startsWith('/api/'))
            return api(req); if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/brand/'))
            return new Response(Bun.file(dist + u.pathname)); return new Response(Bun.file(dist + '/index.html'), { headers: portalShellHeaders(u.pathname) }); } });
    const api = createApi(fixture.db, server.url.origin, { storageRoot: root + '/media' });
    await browser('open', server.url.origin + '/__auth');
}, 60000);
afterAll(async () => { if (!enabled)
    return; release?.(); try {
    if (started)
        await browser('close');
}
finally {
    server?.stop(true);
    await fixture?.teardown();
    if (root)
        await rm(root, { recursive: true, force: true });
} await Bun.write(evidence + '/measurements.json', JSON.stringify(measurements, null, 2)); console.log('Analytics date evidence:', evidence); }, 30000);
native('native Analytics dates retain readable picker space and theme appearance in six themes and three widths', async () => {
    for (const theme of themes) {
        await fixture.db `UPDATE organizations SET internal_theme=${theme},internal_font_pair=${theme} WHERE id=${org}`;
        for (const [w, h] of [[1280, 800], [768, 1024], [1024, 768]]) {
            await browser('set', 'viewport', String(w), String(h));
            await browser('open', server.url.origin + `/projects/${project.id}?view=analytics&from=2026-10-06&to=2026-11-02&status=active&page=1&kind=all`);
            await customDates();
            await browser('wait', '--fn', `document.documentElement.dataset.ossieTheme===${JSON.stringify(theme)}&&document.fonts.status==='loaded'`);
            const state = await ev(`(()=>{const inputs=[...document.querySelectorAll('input[type=date]')];return{theme:document.documentElement.dataset.ossieTheme,width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,inputs:inputs.map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return{rect:r.toJSON(),scheme:s.colorScheme,label:e.labels[0].textContent,value:e.value,min:e.min,max:e.max,type:e.type,font:s.fontFamily}})}})()`);
            measurements.push(state);
            expect(state.inputs.length).toBe(2);
            expect(state.overflow).toBe(false);
            for (const input of state.inputs) {
                expect(input.rect.width).toBeGreaterThanOrEqual(190);
                expect(input.scheme).toBe(theme === 'midnight-signal' ? 'dark' : 'light');
                expect(input.label).toContain('(UTC)');
                expect(input.min).toBe('1970-01-01');
                expect(input.max).toBe('9999-12-31');
                expect(input.type).toBe('date');
            }
            await browser('screenshot', evidence + '/' + theme + '-' + w + '.png');
        }
    }
}, 120000);
native('date edits, native keyboard segments and UTC cohorts survive pending/error/retry without replaced controls', async () => {
    await fixture.db `UPDATE organizations SET internal_theme='midnight-signal',internal_font_pair='midnight-signal' WHERE id=${org}`;
    await browser('set', 'viewport', '1024', '768');
    await browser('open', server.url.origin + `/projects/${project.id}?view=analytics&from=2026-10-06&to=2026-11-02&status=active&page=1&kind=all`);
    await browser('wait', '--fn', `document.querySelector('.project-document-analytics')?.getAttribute('aria-busy')==='false'`);
    await customDates();
    // A selector by its label relationship avoids assuming React's generated IDs.
    const ids = await ev(`[...document.querySelectorAll('input[type=date]')].map(e=>e.id)`);
    await browser('focus', `[id="${ids[0]}"]`);
    const before = await ev(`document.activeElement.value`);
    await browser('press', 'ArrowUp');
    expect(await ev(`document.activeElement.value`)).not.toBe(before);
    // CLI fill empties Chromium's segmented date input. These dispatched native
    // setter/change events test React binding, not trusted human date typing.
    async function setDate(id: string, value: string) { await ev(`(()=>{const e=document.getElementById(${JSON.stringify(id)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('change',{bubbles:true}));return e.value})()`); }
    await setDate(ids[0], '2026-10-01');
    await setDate(ids[1], '2026-10-02');
    await browser('press', 'Alt+ArrowDown');
    await browser('screenshot', evidence + '/native-picker.png');
    await browser('press', 'Escape');
    expect(await ev(`document.activeElement.id`)).toBe(ids[0]);
    await browser('find', 'role', 'button', 'click', '--name', 'Apply filters');
    await browser('wait', '--fn', `document.querySelector('.analytics-range')?.textContent.includes('2026-10-01–2026-10-02, inclusive UTC days')&&document.querySelector('.project-document-analytics')?.getAttribute('aria-busy')==='false'`);
    expect(new URLSearchParams(requests.at(-1)).get('from')).toBe('2026-10-01');
    expect(new URLSearchParams(requests.at(-1)).get('to')).toBe('2026-10-02');
    const identity = await ev(`(()=>{window.__taskDate=document.getElementById(${JSON.stringify(ids[0])});return true})()`);
    expect(identity).toBe(true);
    responseMode = 'held';
    await browser('find', 'role', 'button', 'click', '--name', 'Refresh analytics');
    await browser('wait', '--fn', `document.querySelector('.project-document-analytics')?.getAttribute('aria-busy')==='true'`);
    await browser('focus', `[id="${ids[0]}"]`);
    expect(await ev(`document.activeElement===window.__taskDate&&document.activeElement.value==='2026-10-01'`)).toBe(true);
    await browser('screenshot', evidence + '/held.png');
    responseMode = 'failed';
    release?.();
    await browser('wait', '--text', 'Couldn’t load analytics');
    expect(await ev(`document.activeElement===window.__taskDate`)).toBe(true);
    await browser('screenshot', evidence + '/failed.png');
    responseMode = 'ready';
    await browser('find', 'role', 'button', 'click', '--name', 'Retry analytics');
    await browser('wait', '--fn', `document.querySelector('.project-document-analytics')?.getAttribute('aria-busy')==='false'&&!document.querySelector('.analytics-error')`);
    expect(await ev(`window.__taskDate===document.getElementById(${JSON.stringify(ids[0])})&&window.__taskDate.value==='2026-10-01'`)).toBe(true);
    await browser('set', 'viewport', '640', '400');
    await browser('wait', '--fn', 'innerWidth===640');
    const compact = await ev(`({overflow:document.documentElement.scrollWidth>innerWidth,widths:[...document.querySelectorAll('input[type=date]')].map(e=>e.getBoundingClientRect().width)})`);
    expect(compact.overflow).toBe(false);
    expect(compact.widths.every((width: number) => width >= 190)).toBe(true);
    await browser('screenshot', evidence + '/short-640.png');
    // Shared validation and UTC query semantics are unchanged; this invalid order
    // must focus the invalid end field and must not issue another report read.
    const beforeInvalid = requests.length;
    await setDate(ids[0], '2026-10-03');
    await browser('find', 'role', 'button', 'click', '--name', 'Apply filters');
    await browser('wait', '--text', 'Check the date range.');
    expect(requests.length).toBe(beforeInvalid);
    expect(await ev('document.activeElement.id')).toBe(ids[1]);
    expect(await ev('document.activeElement.getAttribute("aria-invalid")')).toBe('true');
}, 60000);
