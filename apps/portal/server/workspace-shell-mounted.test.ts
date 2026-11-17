import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { beforeAll, afterAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createApi } from './api';

// Full production App/HTTP/SQL acceptance, isolated schema and named browser.
// Build portal first; OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test this file.
// No collaboration room is opened and no database-wide collaboration lease is acquired.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const alphaName = 'Shell Alpha product team with a long workspace name';
const session = `ossie-workspace-shell-${crypto.randomUUID().slice(0, 8)}`;
let root: string, evidence: string, fixture: ReturnType<typeof createHttpFixture>;
let server: ReturnType<typeof Bun.serve>, auth: Client;
let owner: Awaited<ReturnType<typeof fixture.signup>>, member: typeof owner;
let alpha: string, beta: string, projectId: string;
async function browser(...args: string[]) {
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(`Browser ${args.join(" ")} failed: ${err || out}`);
  return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function button(name: string, keyboard = true) {
  const snapshot = await browser('snapshot', '-i');
  const line = snapshot.split('\n').find(line => line.includes(`button ${JSON.stringify(name)}`));
  const ref = line?.match(/ref=(\w+)/)?.[1];
  if (!ref) throw Error(`Current snapshot has no ${name} button.`);
  await evaluate("(() => {window.workspaceClick=null; document.addEventListener('click',e=>{window.workspaceClick={trusted:e.isTrusted};},{once:true,capture:true});return true;})()");
  if (keyboard) { await browser('focus', `@${ref}`); await browser('press', 'Enter'); }
  else await browser('click', `@${ref}`);
  expect(await evaluate('window.workspaceClick')).toEqual({ trusted: true });
}
async function roleClick(role: string, name: string) {
  await browser('snapshot', '-i'); await browser('find', 'role', role, 'click', '--name', name, '--exact');
}
async function open(path: string, actor = owner.client) {
  auth = actor; await browser('open', `${server.url.origin}/__auth`); await browser('open', `${server.url.origin}${path}`);
  await browser('wait', '--fn', "document.fonts.status==='loaded' && !!document.querySelector('.workspace-header')");
}
async function menu() {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes('button "Open account menu for ') || line.includes('button "More workspace options"'))?.match(/ref=(\w+)/)?.[1];
  if (!ref) throw Error('Current account menu trigger is unavailable');
  await browser('focus', `@${ref}`); await browser('press', 'Enter');
  await browser('wait', '--fn', "!!document.querySelector('.workspace-account-dropdown[role=menu]')");
}
async function menuAbsent() { await browser('wait', '--fn', "!document.querySelector('.workspace-account-dropdown[role=menu],.workspace-organization-dropdown[role=menu]')"); }
async function menuAction(name: string) {
  try { await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=menuitem]')).some(item=>item.textContent.trim().startsWith(${JSON.stringify(name)}))`,'--timeout','5000'); }
  catch(error){await Bun.write(`${evidence}/missing-${name.replaceAll(' ','-')}.txt`,await browser('snapshot','-i'));throw error;}
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes(`menuitem "${name}`))?.match(/ref=(\w+)/)?.[1];
  if (!ref) throw Error(`Current menu action ${name} is unavailable`);
  await browser('focus', `@${ref}`); await browser('press', 'Enter');
}
async function organizations() {
  if (await evaluate("!!document.querySelector('.workspace-account-dropdown[role=menu]')")) await browser('press', 'Escape');
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes('button "Choose Organization: '))?.match(/ref=(\w+)/)?.[1];
  if (!ref) throw Error('Current Organization switcher is unavailable');
  await browser('focus', `@${ref}`); await browser('press', 'Enter');
  await browser('wait', '--fn', "!!document.querySelector('.workspace-organization-dropdown[role=menu]')");
}
async function chooseOrganization(name: string) {
  if (!await evaluate("!!document.querySelector('.workspace-organization-dropdown[role=menu]')")) await organizations();
  await menuAction(name);
}
async function widths(phase: string) {
  for (const [width, height] of [[1280, 800], [390, 844], [320, 844]]) {
    await browser('set', 'viewport', String(width), String(height));
    await browser('wait', '--fn', 'document.fonts.status === "loaded"');
    await evaluate('Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>true)');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    const header=await evaluate(`(() => {const names={header:'.workspace-header',organization:'.workspace-current-organization',brand:'.entry-brand',menu:'.workspace-menu-trigger'};return Object.fromEntries(Object.entries(names).map(([name,selector])=>{const element=document.querySelector(selector);if(!element)return[name,null];const css=getComputedStyle(element);return[name,{bounds:element.getBoundingClientRect().toJSON(),outerHTML:element.outerHTML,parents:[element.parentElement?.tagName+"."+element.parentElement?.className,element.parentElement?.parentElement?.tagName+"."+element.parentElement?.parentElement?.className],rules:Array.from(document.styleSheets).flatMap(sheet=>{try{return Array.from(sheet.cssRules).flatMap(rule=>rule.cssRules?Array.from(rule.cssRules):[rule]).filter(rule=>rule.selectorText&&element.matches(rule.selectorText)).map(rule=>rule.cssText)}catch{return[]}}),maxWidth:css.maxWidth,minWidth:css.minWidth,flexGrow:css.flexGrow,flexBasis:css.flexBasis,flexShrink:css.flexShrink,marginRight:css.marginRight,fontSize:css.fontSize,padding:css.padding}]}));})()`);
    await Bun.write(`${evidence}/${phase}-${width}-header.json`,JSON.stringify(header,null,2));
    await browser('screenshot', `${evidence}/${phase}-${width}.png`, '--full');
    await Bun.write(`${evidence}/${phase}-${width}.json`, JSON.stringify(await evaluate("({width:innerWidth,height:innerHeight,text:document.body.innerText,dialogs:Array.from(document.querySelectorAll('[role=dialog]')).map(d=>({text:d.innerText,bounds:d.getBoundingClientRect().toJSON()})),nav:Array.from(document.querySelectorAll('nav')).map(n=>({name:n.getAttribute('aria-label'),bounds:n.getBoundingClientRect().toJSON()}))})"), null, 2));
  }
  await browser('set', 'viewport', '1280', '800');
  await evaluate('Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>true)');
}
async function current(actor = owner.client) { return (await fixture.request('/api/session', actor)).data.activeOrganizationId; }
async function unchangedAppearance() {
  expect(Array.from(await fixture.db`SELECT internal_theme,publication_theme,internal_font_pair,publication_font_pair FROM organizations WHERE id=${alpha}`))
    .toEqual([{ internal_theme: 'ossie-pop', publication_theme: 'ossie-pop', internal_font_pair: 'ossie-pop', publication_font_pair: 'ossie-pop' }]);
  expect(Array.from(await fixture.db`SELECT id FROM organization_appearance_operations`)).toEqual([]);
  expect(Array.from(await fixture.db`SELECT id FROM audit_events WHERE operation='organization.appearance.saved'`)).toEqual([]);
}
beforeAll(async () => {
  if (!enabled) return;
  const url = new URL(Bun.env.DATABASE_URL ?? 'http://missing');
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(url.port) || !isDedicatedTestDatabasePath(url.pathname)) throw Error('Use only the approved local acceptance database.');
  root = await mkdtemp('/tmp/ossie-workspace-shell-118-'); evidence = await mkdtemp('/tmp/ossie-workspace-shell-evidence-118-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_workspace_shell' }); await fixture.setup();
  owner = await fixture.signup('workspace-shell-owner'); const first = await fixture.request('/api/organizations', owner.client, { name: alphaName, slug: 'shell-alpha' }); expect(first.status).toBe(201); alpha = first.data.activeOrganizationId;
  const second = await fixture.request('/api/organizations', owner.client, { name: 'Shell Beta', slug: 'shell-beta' }); expect(second.status).toBe(201); beta = second.data.activeOrganizationId;
  // Search is offered for more than five memberships. These are independent empty tenants.
  for (let i = 1; i <= 4; i++) expect((await fixture.request('/api/organizations', owner.client, { name: `Shell Search ${i}`, slug: `shell-search-${i}` })).status).toBe(201);
  expect((await fixture.request('/api/organizations/select', owner.client, { organizationId: alpha })).status).toBe(200);
  const project = await fixture.request(`/api/organizations/${alpha}/projects`, owner.client, { name: 'Shell private Project', slug: 'shell-private-project' });
  expect(project.status).toBe(201); projectId = project.data.project.id;
  member = await fixture.signup('workspace-shell-member'); await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${alpha},${member.userId},'member'),(${beta},${member.userId},'member')`;
  expect((await fixture.request('/api/organizations/select', member.client, { organizationId: alpha })).status).toBe(200);
  const dist = resolve('apps/portal/dist'); if (!await Bun.file(`${dist}/index.html`).exists()) throw Error('Build portal before acceptance.');
  let api: ReturnType<typeof createApi>;
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/__auth') return new Response('Synthetic session installed.', { headers: { 'Set-Cookie': `${auth.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
    if (path.startsWith('/api/')) return api(req);
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(`${dist}${path}`));
    return new Response(Bun.file(`${dist}/index.html`), { headers: { 'Content-Type': 'text/html' } });
  } }); api = createApi(fixture.db, server.url.origin, { storageRoot: root });
  console.info('Workspace shell acceptance started', JSON.stringify({ schema: fixture.schema, root, evidence, session }));
});
afterAll(async () => {
  if (!enabled) return;
  try { await browser('close'); } finally { server?.stop(true); try { await fixture?.teardown(); } finally { if (root) await rm(root, { recursive: true, force: true }); } }
  console.info('Workspace shell acceptance closed', JSON.stringify({ schema: fixture?.schema, root, evidence, session }));
});

native('full App shell: responsive account and Organization menus retain keyboard, search and actual switching', async () => {
  await open('/?tab=projects'); await browser('wait', '--text', 'Shell private Project'); await widths('projects-admin');
  await menu(); await widths('account-menu-admin');
  const actions = await evaluate("Array.from(document.querySelectorAll('.workspace-account-dropdown [role=menuitem]')).map(item=>item.textContent.trim())");
  expect(actions.some((name: string) => name.includes('My profile'))).toBe(true);
  expect(actions.some((name: string) => name.includes('Settings'))).toBe(true);
  expect(actions.some((name: string) => name.includes('Sign out'))).toBe(true);
  await browser('press', 'Escape'); await menuAbsent();
  expect(await evaluate("document.activeElement?.getAttribute('aria-label')")).toBe('Open account menu for workspace-shell-owner');
  await browser('set', 'viewport', '320', '844'); await button('More workspace options');
  await browser('wait', '--fn', "!!document.querySelector('.workspace-account-dropdown[role=menu]')");
  await browser('press', 'Escape'); await menuAbsent();
  expect(await evaluate("document.activeElement?.getAttribute('aria-label')")).toBe('More workspace options');
  await browser('set', 'viewport', '1280', '800');
  await organizations(); await browser('find', 'label', 'Find an Organization', 'fill', 'No matching tenant');
  await browser('wait', '--text', 'No matching Organizations.');
  expect(await evaluate("document.querySelectorAll('.workspace-organization-dropdown .workspace-dropdown-organization').length")).toBe(0);
  await browser('screenshot', `${evidence}/organization-no-match.png`, '--full');
  await button('Clear search');
  await chooseOrganization('Shell Beta'); await menuAbsent(); await browser('wait', '--text', 'Shell Beta');
  expect(await current()).toBe(beta); expect(await evaluate('document.body.innerText.includes("Shell private Project")')).toBe(false);
  await chooseOrganization(alphaName); await menuAbsent(); await browser('wait', '--text', 'Shell private Project'); expect(await current()).toBe(alpha);
  await menu(); await menuAction('Settings'); await menuAbsent(); await browser('wait', '--text', 'Organization appearance');
  await menu(); await menuAction('Settings'); await menuAbsent(); expect(await evaluate('new URLSearchParams(location.search).get("tab")')).toBe('appearance');
  await unchangedAppearance();
  await evaluate(`(() => {const real=fetch.bind(window);window.workspaceSignoutPosts=0;window.fetch=async(input,init)=>{if(new URL(input,location.href).pathname==='/api/auth/signout'&&init?.method==='POST'){window.workspaceSignoutPosts++;await new Promise(resolve=>window.workspaceRelease=resolve);throw new TypeError('Synthetic signout transport interruption');}return real(input,init);};return true;})()`);
  await menu(); await menuAction('Sign out');
  await browser('wait', '--fn', "typeof window.workspaceRelease==='function'");
  expect(await evaluate("Array.from(document.querySelectorAll('button[aria-label^=\"Choose Organization:\"]')).every(button=>button.disabled)")).toBe(true);
  await evaluate('window.workspaceRelease(); true');
  await browser('wait', '--text', 'The connection ended before we could confirm the result.');
  expect(await evaluate("Array.from(document.querySelectorAll('[role=alert]')).some(node=>node.textContent.includes('The connection ended before we could confirm the result.'))")).toBe(true);
  expect((await fixture.request('/api/session', owner.client)).data.user.id).toBe(owner.userId);
  expect(await evaluate('window.workspaceSignoutPosts')).toBe(1); await widths('signout-error');
}, 120000);

native('full App shell: dirty Appearance guards Organization switching, Sign out and home until explicit discard', async () => {
  await open('/?tab=appearance'); await browser('wait', '--fn', "!!document.querySelector('.appearance-current-cards')&&!document.querySelector('.organization-appearance[aria-busy=true]')");
  await button('Moonstone'); await browser('wait', '--text', 'Unsaved changes');
  await evaluate(`(() => {const real=fetch.bind(window);window.workspaceSelectPosts=[];window.fetch=(input,init)=>{if(new URL(input,location.href).pathname==='/api/organizations/select'&&init?.method==='POST')window.workspaceSelectPosts.push(JSON.parse(init.body));return real(input,init);};return true;})()`);
  await chooseOrganization('Shell Beta'); await browser('wait', '--text', 'Discard your appearance preview?');
  expect(await current()).toBe(alpha); expect(await evaluate('window.workspaceSelectPosts')).toEqual([]);
  await widths('appearance-switch-guard'); await button('Keep editing'); await browser('wait', '--text', 'Unsaved changes');
  expect(await current()).toBe(alpha);
  await menu(); await menuAction('Sign out'); await browser('wait', '--text', 'Discard your appearance preview?');
  expect((await fixture.request('/api/session', owner.client)).data.user.id).toBe(owner.userId); await button('Keep editing');
  await browser('find', 'role', 'link', 'click', '--name', 'Ossie home', '--exact');
  await browser('wait', '--text', 'Discard your appearance preview?'); await button('Keep editing');
  expect(await evaluate('new URLSearchParams(location.search).get("tab")')).toBe('appearance');
  await button('Discard changes'); await browser('wait', '--fn', "!document.querySelector('.appearance-footer')"); await unchangedAppearance();
  await button('Moonstone'); await browser('wait', '--text', 'Unsaved changes');
  await chooseOrganization('Shell Beta'); await browser('wait', '--text', 'Discard your appearance preview?');
  expect(await current()).toBe(alpha); await button('Discard preview'); await menuAbsent(); await browser('wait', '--text', 'Shell Beta');
  expect(await current()).toBe(beta); expect(await evaluate('window.workspaceSelectPosts')).toEqual([{organizationId:beta}]);
  expect(await evaluate('new URLSearchParams(location.search).get("tab")')).toBe('projects'); await unchangedAppearance();
  await chooseOrganization(alphaName); await menuAbsent();
  await open(`/projects/${projectId}?view=settings`); await browser('wait', '--text', 'Project Settings');
  await browser('find','label','Project name','fill','Unsaved Project settings proposal');
  await chooseOrganization('Shell Beta');await browser('wait','--fn', `!!document.querySelector('[role=dialog] button[aria-label="Discard changes"]')`);
  expect(await current()).toBe(alpha);
  expect(await evaluate("document.querySelector('#project-name').value")).toBe('Unsaved Project settings proposal');
  await widths('project-settings-navigation-guard');await browser('press','Escape');
  expect(await current()).toBe(alpha);
  expect((await fixture.request(`/api/projects/${projectId}`,owner.client)).data.project.name).toBe('Shell private Project');
}, 120000);

native('full App shell: Member navigation and actual membership removal clear open menus and tenant details', async () => {
  await open('/?tab=projects', member.client); await browser('wait', '--text', 'Organization Member'); await menu();
  const text = await evaluate("document.querySelector('.workspace-account-dropdown').textContent");
  expect(text.includes('Settings')).toBe(true); expect(text.includes('Invitations')).toBe(false); expect(text.includes('Members')).toBe(false);
  await widths('account-menu-member');
  expect((await fixture.request(`/api/organizations/${alpha}/members/${member.userId}/remove`, owner.client, {})).status).toBe(200);
  await browser('tab', 'new', 'about:blank'); await browser('tab', 't1');
  await browser('wait', '--fn', `!document.body.innerText.includes(${JSON.stringify(alphaName)})&&!document.querySelector('.workspace-account-dropdown[role=menu]')`, '--timeout', '45000');
  const cleared = await evaluate('document.body.innerText');
  for (const secret of [alphaName, 'Shell private Project']) expect(cleared.includes(secret)).toBe(false);
  const refreshed = (await fixture.request('/api/session', member.client)).data;
  expect(refreshed.organizations.map((o: {id: string}) => o.id)).toEqual([beta]);
  await organizations();
  expect(await evaluate("Array.from(document.querySelectorAll('.workspace-dropdown-organization strong')).map(node=>node.textContent)")).toEqual(['Shell Beta']);
  await chooseOrganization('Shell Beta'); await browser('press', 'Escape'); await menuAbsent();
  expect(await current(member.client)).toBe(beta);
  expect((await fixture.request(`/api/organizations/${alpha}/overview`, member.client)).status).toBe(403); await widths('membership-cleared');
}, 120000);

native('full App shell: six saved themes retain scoped navigation and account-menu accessibility at narrow widths', async () => {
  for (const theme of ['ossie-pop','confetti','midnight-signal','citrus-field','atelier','quiet-current']) {
    await fixture.db`UPDATE organizations SET internal_theme=${theme},internal_font_pair=${theme} WHERE id=${alpha}`;
    for (const [width,height] of [[1280,800],[320,844],...(theme==='ossie-pop'?[[640,400]]:[])]) {
      await browser('set','viewport',String(width),String(height)); await open('/?tab=projects');
      await browser('wait','--fn',`document.documentElement.dataset.ossieTheme===${JSON.stringify(theme)}&&document.fonts.status==='loaded'`);
      expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
      for (const [scope,selector] of [['navigation','.workspace-compact-rail nav,.workspace-compact-bottom'],['account','.workspace-account-dropdown']] as const) {
        if(scope==='account') await menu();
        await evaluate('Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>true)');
        await browser('screenshot',`${evidence}/theme-${theme}-${width}-${scope}.png`);
        const audit=JSON.parse(await browser('a11y','--selector',selector,'--tags','wcag2a,wcag2aa,wcag21aa','--json'));
        await Bun.write(`${evidence}/theme-${theme}-${width}-${scope}-axe.json`,JSON.stringify(audit,null,2));
        const result=audit.data??audit; expect(result.violations).toEqual([]);
        // Incomplete checks remain in the evidence; this is scoped automated coverage.
        if(scope==='account') { await browser('press','Escape'); await menuAbsent(); }
      }
    }
  }
  await fixture.db`UPDATE organizations SET internal_theme='ossie-pop',internal_font_pair='ossie-pop' WHERE id=${alpha}`; await unchangedAppearance();
},240000);
