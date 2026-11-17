import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import { portalShellHeaders } from './portal-shell-headers';
import { runFreshSourceProcess } from './fresh-source-process';
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-ownership-review-${crypto.randomUUID().slice(0, 8)}`;
let root: string, evidence: string, fixture: ReturnType<typeof createHttpFixture>, server: ReturnType<typeof Bun.serve>, owner: any, org: string, project: any, started = false;
let responseMode: 'ready' | 'held' | 'failed' = 'ready';
const held: Array<() => void> = [];
function release() { for (const resolve of [...held.splice(0), ...heldTransfers.splice(0)])
    resolve(); }
let peer: any, recipient: any, replacement: any;
let failWrite = false, rejectWrite = false, holdTransfer = false;
const heldTransfers: Array<() => void> = [];
const writes: Array<{
    status: number;
    body: any;
}> = [];
const requests: string[] = [];
async function browser(...args: string[]) {
    started = true;
    const r = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'), env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30000, maxBytes: 1024 * 1024 });
    if (r.exit)
        throw Error(args.join(' ') + ' ' + (r.stderr || r.stdout));
    return r.stdout.trim();
}
async function ev(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
beforeAll(async () => {
    if (!enabled)
        return;
    root = await mkdtemp('/tmp/ossie-ownership-review-');
    evidence = await mkdtemp('/tmp/ossie-ownership-review-evidence-');
    await mkdir(root + '/media', { mode: 0o700 });
    fixture = createHttpFixture({ storageRoot: root + '/media' }, { schemaPrefix: 'ossie_ownership_review' });
    await fixture.setup();
    owner = await fixture.signup('ownership-admin');
    org = await fixture.organization(owner.client, 'ownership-org');
    peer = await fixture.signup('ownership-peer-admin');
    recipient = await fixture.signup('ownership-destination');
    replacement = await fixture.signup('ownership-replacement');
    for (const [actor, role] of [[peer, 'admin'], [recipient, 'member'], [replacement, 'member']] as const)
        await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role)VALUES(${org},${actor.userId},${role})`;
    project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client, { name: 'Ownership Project', slug: 'ownership-project' })).data.project;
    const dist = resolve('apps/portal/dist');
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
            const u = new URL(req.url);
            if (u.pathname === '/__auth')
                return new Response('Synthetic session installed.', { headers: { 'Set-Cookie': `${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
            if (u.pathname.endsWith('/member-candidates')) {
                requests.push(u.search);
                if (responseMode === 'held')
                    await new Promise<void>(resolve => { held.push(resolve); });
                if (responseMode === 'failed')
                    return Response.json({ error: 'Synthetic candidate read failure' }, { status: 503 });
            }
            if (req.method === 'POST' && u.pathname.endsWith('/ownership')) {
                const body = await req.clone().json();
                if (failWrite) {
                    writes.push({ status: 503, body });
                    return Response.json({ error: 'Synthetic write unavailable' }, { status: 503 });
                }
                // A controlled definite rejection is separate from real 409/404
                // responses. Hold delivery only after the response is generated.
                const response = rejectWrite
                    ? Response.json({ error: 'Synthetic transfer rejected.' }, { status: 422 })
                    : await api(req);
                writes.push({ status: response.status, body });
                if (holdTransfer) await new Promise<void>(resolve => heldTransfers.push(resolve));
                return response;
            }
            if (u.pathname.startsWith('/api/'))
                return api(req);
            if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/brand/'))
                return new Response(Bun.file(dist + u.pathname));
            return new Response(Bun.file(dist + '/index.html'), { headers: portalShellHeaders(u.pathname) });
        } });
    const api = createApi(fixture.db, server.url.origin, { storageRoot: root + '/media' });
    await browser('open', server.url.origin + '/__auth');
}, 60000);
afterAll(async () => {
    if (!enabled)
        return;
    release();
    try {
        if (started) {
            try {
                await Bun.write(evidence + '/last-ui.txt', await browser('snapshot', '-i'));
            } finally {
                await browser('close');
            }
        }
    }
    finally {
        server?.stop(true);
        await fixture?.teardown();
        if (root)
            await rm(root, { recursive: true, force: true });
    }
    await Bun.write(evidence + '/writes.json', JSON.stringify(writes, null, 2));
    await Bun.write(evidence+'/candidate-queries.json',JSON.stringify(requests,null,2));
    console.log('Ownership review evidence:', evidence);
}, 30000);
async function activate(name: string) { await browser('wait', '--fn', `[...document.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim()).startsWith(${JSON.stringify(name)})&&!b.disabled)`); const snapshot = await browser('snapshot', '-i'), ref = snapshot.split('\n').find(line => line.includes(`button "${name}`) && !line.includes('[disabled'))?.match(/ref=(\w+)/)?.[1]; if (!ref)
    console.log('Missing named action:', name, snapshot); expect(ref).toBeDefined(); await browser('focus', '@' + ref); await browser('press', 'Enter'); }
async function openTransfer() { await browser('open', server.url.origin + `/projects/${project.id}?view=settings`); await browser('wait', '--fn', `[...document.querySelectorAll('button')].some(button=>button.getAttribute('aria-label')==='Transfer ownership'&&!button.disabled)`); await activate('Transfer ownership'); await browser('wait', '--fn', "document.querySelector('[role=dialog]')&&[...document.querySelectorAll('.member-candidate')].some(b=>!b.disabled)"); }
async function choose(actor: any, name = actor.userId === recipient.userId ? 'ownership-destination' : 'ownership-replacement') {
    await browser('find', 'label', 'Search members', 'fill', name);
    await browser('press', 'Enter');
    // Resolve a native row only after the query's confirmed page replaces the old rows.
    await browser('wait', '--fn', `(() => {const status=document.getElementById('member-candidate-results');return !!status&&!status.textContent.includes('Updating')&&status.textContent.includes(${JSON.stringify(`for “${name}”`)});})()`);
    await browser('wait', '--fn', `[...document.querySelectorAll('.member-candidate')].some(b=>(b.ariaLabel||b.textContent.trim()).includes(${JSON.stringify(name)})&&!b.disabled)`);
    const snapshot = await browser('snapshot', '-i'), ref = snapshot.split('\n').find(line => line.includes('- button "' + name))?.match(/ref=(\w+)/)?.[1];
    expect(ref).toBeDefined();
    await browser('focus', '@' + ref);
    await browser('press', 'Enter');
}
async function proposal() { return ev(`(()=>{const d=document.querySelector('[role=dialog]');return{selected:d?.querySelector('.member-selected')?.textContent??'',continue:[...d.querySelectorAll('button')].find(b=>(b.ariaLabel||b.textContent.trim())==='Continue to review')?.disabled,focus:document.activeElement?.id,inside:d.contains(document.activeElement),overflow:document.documentElement.scrollWidth>innerWidth,buttons:[...d.querySelectorAll('button')].map(b=>b.getAttribute('aria-label')||b.textContent.trim())}})()`); }
async function peerTransfer(actor: any, userId: string, expectedOwnerId: string) { const response = await fetch(server.url.origin + `/api/projects/${project.id}/ownership`, { method: 'POST', headers: { cookie: actor.client.cookie, origin: server.url.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, expectedOwnerId }) }); expect(response.status).toBe(200); }
async function fresh(label: string) {
    // Every scenario owns its delivery controls, even if an earlier assertion
    // stopped before restoring a deliberately failed or held transport.
    failWrite=false;rejectWrite=false;holdTransfer=false;responseMode='ready';release();
    project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client, { name: label, slug: label })).data.project; }
// The second actor uses actual authenticated HTTP; one owned browser drives the UI.
native('stale ownership review clears the obsolete proposed Owner and requires a fresh choice across desktop/tablets', async () => {
    for (const [w, h, different] of [[1280, 800, false], [768, 1024, true], [1024, 768, false]] as const) {
        await fresh('ownership-' + w);
        await browser('set', 'viewport', String(w), String(h));
        await openTransfer();
        await choose(recipient);
        expect(await ev(`document.querySelector('[role=dialog]').querySelectorAll('[role=alert]').length`)).toBe(0);
        await activate('Continue to review');
        responseMode = 'held';
        await peerTransfer(different ? peer : owner, recipient.userId, owner.userId);
        await activate('Transfer to ownership-destination');
        await browser('wait', '--text', 'Review current Owner');
        expect(writes.at(-1)?.status).toBe(409);
        const alerts=await ev(`[...document.querySelector('[role=dialog]').querySelectorAll('[role=alert]')].map(e=>e.textContent.replace(/\\s+/g,' ').trim())`);
        expect(alerts).toHaveLength(1);
        expect(alerts[0]).toContain('The Owner changed from ownership-admin to ownership-destination.');
        expect(alerts[0]).toContain('Review this current Owner before transferring.');
        expect(alerts[0]).not.toContain('The Project Owner changed.');
        await browser('screenshot',evidence+'/conflict-'+w+'.png');
        // Use real sequential keyboard navigation after the submitted action
        // becomes disabled; the detailed alert keeps one recovery action.
        let conflictFocus:any;
        for(let tab=0;tab<6;tab++){
          conflictFocus=await ev(`(()=>{const d=document.querySelector('[role=dialog]'),e=document.activeElement,r=e.getBoundingClientRect();return{name:e.textContent.trim(),inside:d.contains(e),focusVisible:e.matches(':focus-visible'),rect:r.toJSON(),disabled:e.disabled}})()`);
          if(conflictFocus.name==='Review current Owner'&&!conflictFocus.disabled)break;
          await browser('press','Tab');
        }
        expect(conflictFocus.name).toBe('Review current Owner');expect(conflictFocus.inside).toBe(true);expect(conflictFocus.focusVisible).toBe(true);
        await Bun.write(evidence+'/conflict-focus-'+w+'.json',JSON.stringify(conflictFocus,null,2));
        await browser('screenshot',evidence+'/conflict-focus-'+w+'.png');
        responseMode = 'held';
        await browser('press','Enter');
        await browser('wait', '--fn', "!!document.getElementById('candidate-search')");
        const refreshing = await proposal();
        expect(refreshing.selected).toBe('');
        expect(refreshing.continue).toBe(true);
        expect(refreshing.focus).toBe('candidate-search');
        expect(refreshing.inside).toBe(true);
        responseMode = 'ready';
        release();
        await browser('wait', '--fn', "document.getElementById('member-candidate-results')&&!document.getElementById('member-candidate-results').textContent.includes('Updating')");
        const current = await proposal();
        expect(current.continue).toBe(true);
        expect(current.selected).toBe('');
        expect(await ev(`[...document.querySelectorAll('.member-candidate')].some(b=>(b.ariaLabel||b.textContent.trim()).includes('ownership-destination'))`)).toBe(false);
        expect(current.overflow).toBe(false);
        await browser('screenshot', evidence + '/refreshed-' + w + '.png');
        await browser('find', 'label', 'Search members', 'fill', '');
        await choose(replacement);
        await activate('Continue to review');
        expect(await ev(`document.querySelector('.member-consequence').textContent`)).toContain('ownership-replacement');
        await activate('Transfer to ownership-replacement');
        await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
        const result = await fixture.request(`/api/projects/${project.id}`, owner.client);
        expect(result.data.project.owner.id).toBe(replacement.userId);
        expect(writes.at(-1)?.body).toEqual({ userId: replacement.userId, expectedOwnerId: recipient.userId });
        expect(writes.at(-1)?.status).toBe(200);
    }
}, 90000);
native('unknown transfer retains its original proposal until an authoritative mismatch resets the reviewed pair', async () => {
    await fresh('ownership-unknown');
    await openTransfer();
    await choose(recipient);
    await activate('Continue to review');
    failWrite = true;
    await activate('Transfer to ownership-destination');
    await browser('wait', '--fn', `[...document.querySelectorAll('[role=dialog] button')].some(button=>button.getAttribute('aria-label')==='Check current Owner'&&!button.disabled)`);
    expect((await proposal()).selected).toContain('ownership-destination');
    expect((await proposal()).buttons).not.toContain('Transfer to ownership-destination');
    failWrite = false;
    await peerTransfer(peer, replacement.userId, owner.userId);
    const before = writes.length;
    await activate('Check current Owner');
    await browser('wait', '--fn', "document.getElementById('candidate-search')&&document.activeElement.id==='candidate-search'");
    expect(writes.length).toBe(before);
    const checked = await proposal();
    expect(checked.selected).toBe('');
    expect(checked.continue).toBe(true);
    await choose(recipient);
    await activate('Continue to review');
    await activate('Transfer to ownership-destination');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
    expect(writes.at(-1)?.body).toEqual({ userId: recipient.userId, expectedOwnerId: replacement.userId });
    expect(writes.at(-1)?.status).toBe(200);
}, 45000);
native('server rejects a removed candidate and explicit selection review requires a newly eligible person', async () => {
    const unavailable = await fixture.signup('ownership-ineligible');
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role)VALUES(${org},${unavailable.userId},'member')`;
    await fresh('ownership-ineligible');
    await openTransfer();
    await choose(unavailable, 'ownership-ineligible');
    await activate('Continue to review');
    await fixture.db `DELETE FROM organization_memberships WHERE organization_id=${org} AND user_id=${unavailable.userId}`;
    await activate('Transfer to ownership-ineligible');
    await browser('wait', '--text', 'This member is unavailable.');
    expect(writes.at(-1)?.status).toBe(404);
    expect((await fixture.request(`/api/projects/${project.id}`, owner.client)).data.project.owner.id).toBe(owner.userId);
    await activate('Change selection');
    await browser('wait', '--fn', "document.activeElement?.id==='candidate-search'");
    expect((await proposal()).selected).toBe('');
    expect((await proposal()).continue).toBe(true);
    await browser('wait', '--text', 'No matches. Try another name or email.');
    responseMode = 'failed';
    await browser('find', 'label', 'Search members', 'fill', 'ownership-replacement');
    await browser('wait', '--text', 'Retry candidates');
    expect((await proposal()).continue).toBe(true);
    responseMode = 'ready';
    await activate('Retry candidates');
    await choose(replacement);
    await activate('Continue to review');
    await activate('Transfer to ownership-replacement');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
    expect(writes.at(-1)?.status).toBe(200);
}, 45000);

// Native focus is sampled before any recovery key: Tab alone can repair BODY
// and hide the original focus loss after a submitted button is disabled.
native('transfer keeps meaningful dialog focus through held rejection and subsequent error', async () => {
    for (const [status,width,height] of [[409,1280,800],[422,1024,768],[404,768,1024]]) {
        await fresh('ownership-focus-' + status);
        await browser('set','viewport',String(width),String(height));
        let candidate=recipient;
        if(status===404){
            candidate=await fixture.signup('ownership-focus-unavailable');
            await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role)VALUES(${org},${candidate.userId},'member')`;
        }
        await openTransfer();
        await choose(candidate,status===404?'ownership-focus-unavailable':'ownership-destination');
        await activate('Continue to review');
        if(status===409)await peerTransfer(peer,recipient.userId,owner.userId);
        if(status===404)await fixture.db`DELETE FROM organization_memberships WHERE organization_id=${org} AND user_id=${candidate.userId}`;
        await ev(`(()=>{window.__transferTitle=document.querySelector('[role=dialog] h2');return true})()`);
        rejectWrite=status===422;holdTransfer=true;
        const before=writes.length;
        await activate('Transfer to '+(status===404?'ownership-focus-unavailable':'ownership-destination'));
        const until=Date.now()+4000;while(!heldTransfers.length&&Date.now()<until)await Bun.sleep(10);
        expect(heldTransfers.length).toBe(1);
        expect(writes.length).toBe(before+1);expect(writes.at(-1)?.status).toBe(status);
        async function trace(ms:number){return ev(`new Promise(resolve=>{const samples=[],start=performance.now();requestAnimationFrame(function tick(){const e=document.activeElement,d=document.querySelector('[role=dialog]'),r=e.getBoundingClientRect();samples.push({name:e.textContent.trim(),tag:e.tagName,sameTitle:e===window.__transferTitle,inside:!!d?.contains(e),windowFocused:document.hasFocus(),visible:e.matches(':focus-visible'),within:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth});if(performance.now()-start<${ms})requestAnimationFrame(tick);else resolve(samples)});})`);}
        const pending=await trace(600);
        await Bun.write(evidence+'/pending-focus-'+status+'.json',JSON.stringify(pending,null,2));
        expect([...new Set(pending.map((s:any)=>s.tag))]).toEqual(['H2']);
        expect(pending.every((s:any)=>s.sameTitle&&s.inside&&s.windowFocused&&s.visible&&s.within)).toBe(true);
        await browser('press','Tab');await browser('press','Shift+Tab');
        expect(await ev(`document.activeElement===window.__transferTitle`)).toBe(true);
        holdTransfer=false;rejectWrite=false;release();
        await browser('wait','--fn',"document.querySelector('[role=dialog] [role=alert]')&&!document.querySelector('[role=dialog] [role=status]')");
        const settled=await trace(1200);
        await Bun.write(evidence+'/error-focus-'+status+'.json',JSON.stringify(settled,null,2));
        expect(settled.every((s:any)=>s.sameTitle&&s.inside&&s.windowFocused&&s.visible&&s.within)).toBe(true);
        expect(await ev("document.querySelector('[role=dialog]').querySelectorAll('[role=alert]').length")).toBe(1);
        const actual=(await fixture.request(`/api/projects/${project.id}`,owner.client)).data.project;
        expect(actual.owner.id).toBe(status===409?recipient.userId:owner.userId);
        expect(writes.length).toBe(before+1);
        // Once the user moves to a recovery control, no late completion focus
        // should take the dialog back to its title.
        await browser('press','Tab');
        expect(await ev(`(()=>{window.__chosenRecovery=document.activeElement;return document.querySelector('[role=dialog]').contains(document.activeElement)&&document.activeElement.tagName==='BUTTON'})()`)).toBe(true);
        await browser('wait','350');
        expect(await ev('document.activeElement===window.__chosenRecovery')).toBe(true);
        const tooltipSelector='[data-slot="tooltip-content"][data-open]';
        const popups=await ev(`({tooltips:Array.from(document.querySelectorAll(${JSON.stringify(tooltipSelector)})).filter(node=>node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})).map(node=>node.textContent),dialogs:document.querySelectorAll('[role=dialog]').length})`);
        await Bun.write(evidence+'/error-focus-'+status+'-before-escape.json',JSON.stringify(popups,null,2));
        // The focused icon action may expose a tooltip. Escape dismisses that
        // observed innermost popup before dismissing the ownership dialog.
        if(popups.tooltips.length){
            expect(popups.dialogs).toBe(1);
            await browser('press','Escape');
            await browser('wait','--fn',`!Array.from(document.querySelectorAll(${JSON.stringify(tooltipSelector)})).some(node=>node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))`);
            expect(await ev(`document.querySelectorAll('[role=dialog]').length`)).toBe(1);
            expect(await ev('document.activeElement===window.__chosenRecovery')).toBe(true);
        }
        await browser('press','Escape');
        await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
    }
},60000);
