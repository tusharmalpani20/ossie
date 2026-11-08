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
    throw Error(args.join(' ') + ' ' + (r.stderr || r.stdout)); return r.stdout.trim(); }
async function ev(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function activate(name: string) { await browser('wait', '--fn', `[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled)`); const snapshot = await browser('snapshot', '-i'), ref = snapshot.split('\n').find(row => row.includes(`- button "${name}"`) && !row.includes('[disabled'))?.match(/ref=(e\d+)/)?.[1]; expect(ref).toBeDefined(); await browser('focus', '@' + ref); await browser('press', 'Enter'); }
async function peerTransfer(userId: string, expectedOwnerId: string) { expect((await fixture.request(`/api/projects/${project.id}/ownership`, admin.client, { userId, expectedOwnerId })).status).toBe(200); }
async function fresh(label: string) { project = (await fixture.request(`/api/organizations/${org}/projects`, admin.client, { name: label, slug: label })).data.project; await peerTransfer(actor.userId, admin.userId); }
async function open(view: 'members' | 'settings') { await browser('open', server.url.origin + `/projects/${project.id}?view=${view}`); await browser('wait', '--fn', view === 'members' ? "[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Add Organization member'&&!b.disabled)" : "document.getElementById('project-name')&&!document.getElementById('project-name').readOnly"); }
async function prepareAdd() {
    await open('members');await activate('Add Organization member');
    await browser('find','label','Search members','fill','authority-candidate');
    await browser('press','Enter');
    // Resolve the candidate only after the actual submitted query replaces the
    // initial unfiltered rows; debounce retirement must not invalidate its ref.
    await browser('wait','--fn',`document.querySelector('#member-candidate-results')?.textContent.trim()==='1 eligible member for “authority-candidate”'&&[...document.querySelectorAll('.member-candidate')].some(b=>b.textContent.includes('authority-candidate')&&!b.disabled)`);
    const snapshot=await browser('snapshot','-i'),ref=snapshot.split('\n').find(row=>row.includes('- button "authority-candidate'))?.match(/ref=(e\d+)/)?.[1];
    expect(ref).toBeDefined();await browser('focus','@'+ref);await browser('press','Enter');
    await browser('wait','--fn',`[...document.querySelectorAll('.member-candidate[aria-pressed=true]')].some(b=>b.textContent.includes('authority-candidate'))`);
    await activate('Review member');
}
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
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.querySelector('.project-members')&&![...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Add Organization member')");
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
    expect(await ev('(document.activeElement.ariaLabel||document.activeElement.textContent).trim()')).toBe('Dismiss member action error');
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
    await browser('wait', '--fn', "document.getElementById('project-name')?.readOnly&&![...document.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim())==='Save changes')");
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
    await activate('Discard changes');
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

// Do not seed focus inside the popup: the actual Add opener owns the handoff.
// Capture real background controls separately from transient BaseUI guards.
native('Add candidate readiness contains native forward and reverse entry keys', async () => {
    const traces:any[]=[];
    for(const [width,height] of [[1440,1000],[1024,768],[768,1024]])for(const entry of ['keyboard','pointer']){
        await fresh('add-keys-'+width+'-'+entry);
        await browser('close');
        await browser('set','viewport',String(width),String(height));
        await browser('open',server.url.origin+'/__auth');await open('members');
        if(entry==='keyboard')await activate('Add Organization member');
        else await browser('find','role','button','click','--name','Add Organization member','--exact');
        await browser('wait','--fn',"[...document.querySelectorAll('.member-candidate')].some(b=>!b.disabled)");
        const trace:any[]=[];
        for(const key of ['Tab','Shift+Tab'])for(let i=0;i<5;i++){
            await browser('press',key);
            trace.push({key,...await ev(`(()=>{const e=document.activeElement,d=document.querySelector('[role=dialog]'),r=e.getBoundingClientRect();return{tag:e.tagName,id:e.id,name:(e.getAttribute('aria-label')||e.textContent).trim().slice(0,120),dialogOpen:!!d,inside:!!d?.contains(e),guard:e.hasAttribute('data-base-ui-focus-guard'),windowFocused:document.hasFocus(),visible:e.matches(':focus-visible'),within:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth}})()`)});
        }
        traces.push({width,height,entry,trace});await Bun.write(evidence+'/add-entry-keys.json',JSON.stringify(traces,null,2));
        expect(trace.filter(s=>!s.guard&&!s.inside)).toEqual([]);
        expect(trace.every(s=>s.dialogOpen&&s.windowFocused)).toBe(true);
        expect((await fixture.request(`/api/projects/${project.id}`,admin.client)).data.project.owner.id).toBe(actor.userId);
        expect((await fixture.db`SELECT count(*)::int n FROM project_memberships WHERE project_id=${project.id} AND user_id=${candidate.userId}`)[0].n).toBe(0);
        await browser('press','Escape');await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
    }
},90000);
