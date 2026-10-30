import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import { portalShellHeaders } from './portal-shell-headers';
import { runFreshSourceProcess } from './fresh-source-process';
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-authority-result-${crypto.randomUUID().slice(0, 8)}`;
let root: string, evidence: string, fixture: ReturnType<typeof createHttpFixture>, server: ReturnType<typeof Bun.serve>, admin: any, actor: any, candidate: any, nextOwner: any, org: string, project: any, started = false;
let holdWrite = false, holdRead = false;
const held: Array<() => void> = [], writes: any[] = [];
let refusal: {
    path: 'settings' | 'members';
    status: number;
    message: string;
} | null = null;
const release = () => { for (const resolve of held.splice(0))
    resolve(); };
async function browser(...args: string[]) { started = true; const r = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'), env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30000, maxBytes: 1024 * 1024 }); if (r.exit)
    throw Error(args[0] + ' ' + (r.stderr || r.stdout)); return r.stdout.trim(); }
async function ev(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function activate(name: string) { await browser('wait', '--fn', `[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(name)}&&!b.disabled)`); const snapshot = await browser('snapshot', '-i'), ref = snapshot.split('\n').find(row => row.includes(`- button "${name}"`) && !row.includes('[disabled'))?.match(/ref=(e\d+)/)?.[1]; expect(ref).toBeDefined(); await browser('focus', '@' + ref); await browser('press', 'Enter'); }
async function peerTransfer(userId: string, expectedOwnerId: string) { expect((await fixture.request(`/api/projects/${project.id}/ownership`, admin.client, { userId, expectedOwnerId })).status).toBe(200); }
async function fresh(label: string) { project = (await fixture.request(`/api/organizations/${org}/projects`, admin.client, { name: label, slug: label })).data.project; await peerTransfer(actor.userId, admin.userId); }
async function open(view: 'members' | 'settings') { await browser('open', server.url.origin + `/projects/${project.id}?view=${view}`); await browser('wait', '--fn', view === 'members' ? "[...document.querySelectorAll('button')].some(b=>b.textContent==='Add Organization member'&&!b.disabled)" : "document.getElementById('project-name')&&!document.getElementById('project-name').readOnly"); }
async function prepareAdd() { await open('members'); await activate('Add Organization member'); await browser('find', 'label', 'Search eligible Organization members', 'fill', 'authority-candidate'); await browser('wait', '--fn', "[...document.querySelectorAll('.member-candidate')].some(b=>b.textContent.includes('authority-candidate')&&!b.disabled)"); const snapshot = await browser('snapshot', '-i'), ref = snapshot.split('\n').find(row => row.includes('- button "authority-candidate'))?.match(/ref=(e\d+)/)?.[1]; expect(ref).toBeDefined(); await browser('focus', '@' + ref); await browser('press', 'Enter'); await activate('Continue to review'); }
const addMessage = "Couldn't add this member. Check your Project permissions and try again.", settingsMessage = "Couldn't save Project settings. Check your Project permissions and try again.";
beforeAll(async () => {
    if (!enabled)
        return;
    root = await mkdtemp('/tmp/ossie-authority-result-');
    evidence = await mkdtemp('/tmp/ossie-authority-result-evidence-');
    await mkdir(root + '/media', { mode: 0o700 });
    fixture = createHttpFixture({ storageRoot: root + '/media' }, { schemaPrefix: 'ossie_authority_result' });
    await fixture.setup();
    admin = await fixture.signup('authority-admin');
    actor = await fixture.signup('authority-owner');
    candidate = await fixture.signup('authority-candidate');
    nextOwner = await fixture.signup('authority-next');
    org = await fixture.organization(admin.client, 'authority-org');
    for (const person of [actor, candidate, nextOwner])
        await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role)VALUES(${org},${person.userId},'member')`;
    const dist = resolve('apps/portal/dist');
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) { const u = new URL(req.url); if (u.pathname === '/__auth')
            return new Response('Synthetic session installed.', { headers: { 'Set-Cookie': `${actor.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } }); if (u.pathname.startsWith('/api/')) {
            if (req.method === 'POST' && (u.pathname.endsWith('/members') || u.pathname.endsWith('/settings'))) {
                const body = await req.clone().json(), response = refusal && u.pathname.endsWith('/' + refusal.path) ? Response.json({ error: refusal.message }, { status: refusal.status }) : await api(req);
                writes.push({ path: u.pathname, status: response.status, body });
                if (holdWrite)
                    await new Promise<void>(resolve => held.push(resolve));
                return response;
            }
            const response = await api(req);
            if (holdRead && req.method === 'GET' && u.pathname === `/api/projects/${project.id}`)
                await new Promise<void>(resolve => held.push(resolve));
            return response;
        } if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/brand/'))
            return new Response(Bun.file(dist + u.pathname)); return new Response(Bun.file(dist + '/index.html'), { headers: portalShellHeaders(u.pathname) }); } });
    const api = createApi(fixture.db, server.url.origin, { storageRoot: root + '/media' });
    await browser('open', server.url.origin + '/__auth');
}, 60000);
afterAll(async () => { if (!enabled)
    return; release(); try {
    if (started) {
        try {
            await Bun.write(evidence + '/last-ui.txt', await browser('snapshot', '-i'));
        }
        finally {
            await browser('close');
        }
    }
}
finally {
    server?.stop(true);
    await fixture?.teardown();
    if (root)
        await rm(root, { recursive: true, force: true });
} await Bun.write(evidence + '/writes.json', JSON.stringify(writes, null, 2)); console.log('Authority result evidence:', evidence); }, 30000);
native('rejected stale Add remains explicit after the confirmed Member roster replaces its dialog', async () => { for (const [w, h] of [[1280, 800], [768, 1024], [1024, 768]]) {
    await fresh('add-rejected-' + w);
    await browser('set', 'viewport', String(w), String(h));
    await prepareAdd();
    await peerTransfer(nextOwner.userId, actor.userId);
    holdWrite = w === 768;
    await activate('Add authority-candidate to Project');
    if (holdWrite) {
        await waitHeld();
        expect(await ev(`!!document.querySelector('[role=dialog]')`)).toBe(true);
        holdWrite = false;
        release();
    }
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.querySelector('.project-members')&&![...document.querySelectorAll('button')].some(b=>b.textContent==='Add Organization member')");
    expect(writes.at(-1)?.status).toBe(403);
    expect(await ev(`document.body.innerText.includes(${JSON.stringify(addMessage)})`)).toBe(true);
    expect((await fixture.db `SELECT count(*)::int AS n FROM project_memberships WHERE project_id=${project.id} AND user_id=${candidate.userId}`)[0].n).toBe(0);
    await browser('wait', '--fn', `document.activeElement?.id==='member-action-result'&&!document.getAnimations().some(a=>a.playState==='running')`);
    expect(await ev(`document.getElementById('member-action-result').getAttribute('role')`)).toBe('alert');
    await browser('screenshot', evidence + '/add-' + w + '.png');
    await browser('find', 'label', 'Search Project members', 'fill', 'authority-next');
    await browser('wait', '--text', '1 matching member for “authority-next”');
    expect(await ev(`document.body.innerText.includes(${JSON.stringify(addMessage)})`)).toBe(true);
    await browser('focus', '#member-action-result');
    await browser('press', 'Tab');
    expect(await ev('document.activeElement.textContent.trim()')).toBe('Dismiss member action error');
    await browser('press', 'Enter');
    expect(await ev(`document.body.innerText.includes(${JSON.stringify(addMessage)})`)).toBe(false);
    expect(await ev('document.activeElement.tagName')).toBe('H1');
} }, 90000);
native('rejected stale Settings shows saved values and a persistent contextual result after Member access is confirmed', async () => { for (const [w, h] of [[1280, 800], [768, 1024], [1024, 768]]) {
    await fresh('settings-rejected-' + w);
    await browser('set', 'viewport', String(w), String(h));
    await open('settings');
    await browser('find', 'label', 'Project name', 'fill', 'Unconfirmed local proposal ' + w);
    await peerTransfer(nextOwner.userId, actor.userId);
    holdWrite = w === 768;
    holdRead = w === 1024;
    await activate('Save changes');
    if (holdWrite || holdRead) {
        await waitHeld();
        expect(await ev(`document.body.innerText.includes('Waiting for Ossie to confirm the result.')`)).toBe(true);
        holdWrite = false;
        holdRead = false;
        release();
    }
    await browser('wait', '--fn', "document.getElementById('project-name')?.readOnly&&![...document.querySelectorAll('button')].some(b=>b.textContent==='Save changes')");
    expect(writes.at(-1)?.status).toBe(403);
    expect(await ev(`document.body.innerText.includes(${JSON.stringify(settingsMessage)})`)).toBe(true);
    expect(await ev("document.getElementById('project-name').value")).toBe(project.name);
    expect((await fixture.request(`/api/projects/${project.id}`, admin.client)).data.project.name).toBe(project.name);
    await browser('wait', '--fn', `document.activeElement?.id==='project-settings-result'`);
    expect(await ev(`document.getElementById('project-settings-result').getAttribute('role')`)).toBe('alert');
    expect(await ev(`document.body.innerText.includes('Project details saved.')`)).toBe(false);
    await browser('screenshot', evidence + '/settings-' + w + '.png');
    await browser('find', 'role', 'link', 'click', '--name', 'Ossie home', '--exact');
    await browser('wait', '--text', 'Leave these settings?');
    await activate('Discard');
    await browser('wait', '--fn', `!document.querySelector('.project-settings')&&!document.querySelector('[role=dialog]')`);
} }, 90000);
async function waitHeld() { const deadline = Date.now() + 5000; while (!held.length && Date.now() < deadline)
    await Bun.sleep(10); expect(held.length).toBeGreaterThan(0); }
native('valid Owner operations and independent403/unknown failures keep distinct results and explicit retries', async () => {
    await fresh('authority-positive');
    await prepareAdd();
    refusal = { path: 'members', status: 403, message: 'Synthetic origin check refusal.' };
    await activate('Add authority-candidate to Project');
    await browser('wait', '--text', 'Synthetic origin check refusal.');
    expect(writes.at(-1)?.status).toBe(403);
    expect(await ev(`!!document.querySelector('[role=dialog]')&&!document.getElementById('member-action-result')`)).toBe(true);
    refusal = null;
    await activate('Add authority-candidate to Project');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
    expect(writes.at(-1)?.status).toBe(200);
    expect((await fixture.db `SELECT count(*)::int AS n FROM project_memberships WHERE project_id=${project.id} AND user_id=${candidate.userId}`)[0].n).toBe(1);
    await open('settings');
    await browser('find', 'label', 'Project name', 'fill', 'Saved valid Owner title');
    await activate('Save changes');
    await browser('wait', '--text', 'Project details saved.');
    expect(writes.at(-1)?.status).toBe(200);
    expect((await fixture.request(`/api/projects/${project.id}`, admin.client)).data.project.name).toBe('Saved valid Owner title');
    await browser('find', 'label', 'Project name', 'fill', 'Retained other-cause proposal');
    refusal = { path: 'settings', status: 403, message: 'Synthetic origin check refusal.' };
    await activate('Save changes');
    await browser('wait', '--text', "Couldn't save Project settings. Synthetic origin check refusal.");
    expect(await ev(`!document.getElementById('project-name').readOnly&&document.getElementById('project-name').value==='Retained other-cause proposal'`)).toBe(true);
    refusal = { path: 'settings', status: 503, message: 'Synthetic network unavailable.' };
    await activate('Save changes');
    await browser('wait', '--text', 'The result is unconfirmed. Your proposal is preserved.');
    expect(writes.at(-1)?.status).toBe(503);
    expect(await ev(`document.getElementById('project-name').value`)).toBe('Retained other-cause proposal');
    const before = writes.length;
    refusal = null;
    await activate('Check saved settings');
    await browser('wait', '--text', 'The saved settings differ from your proposal.');
    expect(writes.length).toBe(before);
    await activate('Keep my proposal for review');
    await activate('Save changes');
    await browser('wait', '--text', 'Project details saved.');
    expect(writes.at(-1)?.status).toBe(200);
}, 60000);
