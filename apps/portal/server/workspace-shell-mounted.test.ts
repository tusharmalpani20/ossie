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
async function menu() { await button('Open Workspace menu'); await browser('wait', '--text', 'Workspace menu'); }
async function menuAbsent() { await browser('wait', '--fn', "!Array.from(document.querySelectorAll('[role=dialog]')).some(d=>d.textContent.includes('Workspace menu'))"); }
async function chooseOrganization(name: string, role = 'Admin') {
  await roleClick('combobox', 'Organization');
  try {await browser('wait','--text',`${name} · ${role}`);} catch(error) {await browser('screenshot',`${evidence}/organization-choice-failure.png`);await Bun.write(`${evidence}/organization-choice-failure.json`,JSON.stringify(await evaluate('({active:document.activeElement?.outerHTML,input:document.querySelector("#organization-search")?.value,body:document.body.innerText,selects:Array.from(document.querySelectorAll("[role=combobox],[role=listbox],[role=option]")).map(e=>({html:e.outerHTML,bounds:e.getBoundingClientRect().toJSON()}))})'),null,2));throw error;} await roleClick('option', `${name} · ${role}`);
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
    if(width<=390&&header.header)expect(header.header.bounds.height).toBeLessThanOrEqual(70);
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
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hostname !== '127.0.0.1' || url.port !== '5432' || url.pathname !== '/ossie_rebuild') throw Error('Use only the approved local acceptance database.');
  root = await mkdtemp('/tmp/ossie-workspace-shell-118-'); evidence = await mkdtemp('/tmp/ossie-workspace-shell-evidence-118-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_workspace_shell' }); await fixture.setup();
  owner = await fixture.signup('workspace-shell-owner'); const first = await fixture.request('/api/organizations', owner.client, { name: alphaName, slug: 'shell-alpha' }); expect(first.status).toBe(201); alpha = first.data.activeOrganizationId;
  const second = await fixture.request('/api/organizations', owner.client, { name: 'Shell Beta', slug: 'shell-beta' }); expect(second.status).toBe(201); beta = second.data.activeOrganizationId;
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

native('full App shell: responsive navigation, menu keyboard, search and real Organization switching', async () => {
  await open('/?tab=projects'); await browser('wait', '--text', 'Shell private Project'); await widths('projects-admin');
  await menu(); await widths('workspace-menu-admin');
  const text = await evaluate("Array.from(document.querySelectorAll('[role=dialog]')).find(d=>d.textContent.includes('Workspace menu')).textContent");
  for (const action of ['Appearance', 'Invitations', 'Create Organization', 'Sign out']) expect(text.includes(action)).toBe(true);
  await browser('press', 'Escape'); await menuAbsent();
  expect(await evaluate('document.activeElement?.textContent.trim()')).toBe('Menu');
  await browser('set','viewport','320','844');await button('More workspace options');await browser('wait','--text','Workspace menu');
  await browser('press','Escape');await menuAbsent();expect(await evaluate('document.activeElement?.textContent.trim()')).toBe('More');
  await button('More workspace options');await browser('set','viewport','1280','800');await browser('press','Escape');await menuAbsent();
  expect(await evaluate('document.activeElement?.textContent.trim()')).toBe('Menu');
  await menu(); await browser('snapshot', '-i'); await browser('find', 'label', 'Find an Organization', 'fill', 'No matching tenant');
  await roleClick('combobox', 'Organization'); await browser('wait', '--text', 'No matching Organizations.');
  expect(await evaluate('document.querySelectorAll("[role=option]").length')).toBe(0); await widths('organization-no-match');
  await browser('press', 'Escape');await browser('wait','--fn','document.querySelector(".workspace-menu-dialog [role=combobox]").getAttribute("aria-expanded")==="false"'); await browser('snapshot', '-i'); await browser('focus','#organization-search');await Bun.write(`${evidence}/search-clearing-state.json`,JSON.stringify(await evaluate('({active:document.activeElement?.outerHTML,input:document.querySelector("#organization-search")?.outerHTML,dialogs:Array.from(document.querySelectorAll("[role=dialog],[role=listbox]")).map(e=>({html:e.outerHTML,bounds:e.getBoundingClientRect().toJSON()}))})'),null,2));expect(await evaluate('document.activeElement?.id')).toBe('organization-search');await browser('press','Control+A');await browser('press','Backspace');expect(await evaluate('document.querySelector("#organization-search").value')).toBe('');
  await chooseOrganization('Shell Beta'); await menuAbsent(); await browser('wait', '--text', 'Shell Beta');
  expect(await current()).toBe(beta); expect(await evaluate('document.body.innerText.includes("Shell private Project")')).toBe(false);
  await menu(); await chooseOrganization(alphaName); await menuAbsent(); await browser('wait', '--text', 'Shell private Project'); expect(await current()).toBe(alpha);
  await menu(); await button('Appearance'); await menuAbsent(); await browser('wait', '--text', 'Organization appearance');
  // Accepted navigation to the current path still closes the open menu.
  await menu(); await button('Appearance'); await menuAbsent(); expect(await evaluate('new URLSearchParams(location.search).get("tab")')).toBe('appearance');
  await unchangedAppearance();
  // A controlled pre-HTTP failure exercises real pending locks and rendered
  // error retention. It creates no logout request or fabricated response.
  await menu();
  await evaluate(`(() => {const real=fetch.bind(window);let first=true;window.workspaceSignoutPosts=0;window.fetch=async(input,init)=>{if(new URL(input,location.href).pathname==='/api/auth/signout'&&init?.method==='POST'){window.workspaceSignoutPosts++;if(first){first=false;await new Promise(resolve=>window.workspaceRelease=resolve);throw new TypeError('Synthetic signout transport interruption');}}return real(input,init);};return true;})()`);
  await button('Sign out');
  await browser('wait', '--fn', 'document.querySelector(".workspace-menu-dialog [role=combobox]").disabled');
  expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog] button')).find(b=>b.textContent.trim()==='Create Organization').disabled")).toBe(true);
  await evaluate('window.workspaceRelease(); true');
  await browser('wait', '--text', 'The connection ended before we could confirm the result.');
  expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog]')).some(d=>d.textContent.includes('The connection ended before we could confirm the result.'))")).toBe(true);
  expect((await fixture.request('/api/session', owner.client)).data.user.id).toBe(owner.userId);
  expect(await evaluate('window.workspaceSignoutPosts')).toBe(1); await widths('signout-error-menu');
  await browser('press', 'Escape'); await menuAbsent();
}, 120000);

native('full App shell: dirty Appearance blocks Organization switch and Sign out until explicit cancellation/discard', async () => {
  await open('/?tab=appearance'); await browser('wait', '--text', 'Both choices are saved.'); await button('Midnight Signal');
  await browser('wait', '--text', 'Unsaved preview: Internal');
  await evaluate(`(() => {const real=fetch.bind(window);window.workspaceSelectPosts=[];window.fetch=(input,init)=>{if(new URL(input,location.href).pathname==='/api/organizations/select'&&init?.method==='POST')window.workspaceSelectPosts.push(JSON.parse(init.body));return real(input,init);};return true;})()`);
  await menu(); await chooseOrganization('Shell Beta');
  await browser('wait', '--text', 'Discard your appearance preview?'); expect(await current()).toBe(alpha);
  expect(await evaluate('window.workspaceSelectPosts')).toEqual([]);
  await widths('appearance-switch-guard'); await button('Keep editing'); expect(await evaluate('window.workspaceSelectPosts')).toEqual([]); await browser('wait', '--text', 'Unsaved preview: Internal');
  expect(await current()).toBe(alpha); expect(await evaluate('new URLSearchParams(location.search).get("tab")')).toBe('appearance');
  // Resolve the menu before inspecting the actual Appearance proposal controls.
  if (await evaluate("Array.from(document.querySelectorAll('[role=dialog]')).some(d=>d.textContent.includes('Workspace menu'))")) { await browser('press', 'Escape'); await menuAbsent(); }
  await menu(); await button('Sign out'); await browser('wait', '--text', 'Discard your appearance preview?');
  expect((await fixture.request('/api/session', owner.client)).data.user.id).toBe(owner.userId); await button('Keep editing');
  if (await evaluate("Array.from(document.querySelectorAll('[role=dialog]')).some(d=>d.textContent.includes('Workspace menu'))")) { await browser('press', 'Escape'); await menuAbsent(); }
  await browser('snapshot', '-i'); await browser('find', 'role', 'link', 'click', '--name', 'Ossie home', '--exact');
  await browser('wait', '--text', 'Discard your appearance preview?'); await button('Keep editing');
  expect(await evaluate('new URLSearchParams(location.search).get("tab")')).toBe('appearance'); await browser('wait', '--text', 'Unsaved preview: Internal');
  await button('Cancel preview'); await browser('wait', '--text', 'Both choices are saved.'); await unchangedAppearance();
  await button('Midnight Signal'); await browser('wait', '--text', 'Unsaved preview: Internal');
  await menu(); await chooseOrganization('Shell Beta'); await browser('wait', '--text', 'Discard your appearance preview?');
  expect(await current()).toBe(alpha); await button('Discard preview'); await menuAbsent(); await browser('wait', '--text', 'Shell Beta');
  expect(await current()).toBe(beta); expect(await evaluate('window.workspaceSelectPosts')).toEqual([{organizationId:beta}]); expect(await evaluate('new URLSearchParams(location.search).get("tab")')).toBe('projects');
  expect(await evaluate('document.body.innerText.includes("Unsaved preview: Internal")')).toBe(false); await unchangedAppearance();
  await menu(); await chooseOrganization(alphaName); await menuAbsent();
  await open(`/projects/${projectId}?view=settings`); await browser('wait', '--text', 'Return from Project settings'); await menu();
  expect(await evaluate('document.querySelector(".workspace-menu-dialog [role=combobox]").disabled')).toBe(true);
  expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog] button')).filter(b=>['Sign out','Create Organization'].includes(b.textContent.trim())).every(b=>b.disabled)")).toBe(true);
  await widths('project-settings-menu-locked'); await browser('press', 'Escape');
}, 120000);

native('full App shell: Member actions and real removed membership clear an open menu and tenant details', async () => {
  await open('/?tab=projects', member.client); await browser('wait', '--text', 'Organization Member'); await menu(); await widths('workspace-menu-member');
  const text = await evaluate("Array.from(document.querySelectorAll('[role=dialog]')).find(d=>d.textContent.includes('Workspace menu')).textContent");
  expect(text.includes('Appearance')).toBe(true); expect(text.includes('Invitations')).toBe(false); expect(text.includes('Members')).toBe(false);
  expect((await fixture.request(`/api/organizations/${alpha}/members/${member.userId}/remove`, owner.client, {})).status).toBe(200);
  // Native tab activation triggers normal focus refresh; the normal 30-second
  // session refresh is also allowed to settle if the browser omits window focus.
  await browser('tab', 'new', 'about:blank'); await browser('tab', 't1');
  await browser('wait', '--fn', `!document.body.innerText.includes(${JSON.stringify(alphaName)}) && !document.body.innerText.includes('Workspace menu')`, '--timeout', '45000');
  const cleared = await evaluate('document.body.innerText'); for (const secret of [alphaName, 'Shell private Project']) expect(cleared.includes(secret)).toBe(false);
  expect(await evaluate('document.querySelectorAll("[role=dialog]").length')).toBe(0);
  const refreshed=(await fixture.request('/api/session', member.client)).data;
  expect(refreshed.organizations.map((o:{id:string})=>o.id)).toEqual([beta]);
  await menu(); await roleClick('combobox','Organization');await browser('wait','--text','Shell Beta · Member');
  expect(await evaluate('Array.from(document.querySelectorAll("[role=option]")).map(o=>o.textContent.trim())')).toEqual(['Shell Beta · Member']);
  await roleClick('option','Shell Beta · Member');
  expect(await current(member.client)).toBe(beta); await browser('press','Escape');await menuAbsent();
  expect((await fixture.request(`/api/organizations/${alpha}/overview`, member.client)).status).toBe(403);
  await widths('membership-cleared');
}, 120000);


native('full App shell: six synthetic saved themes, scoped navigation/menu accessibility and compact reflow', async () => {
  const themes = ['ossie-pop','confetti','midnight-signal','citrus-field','atelier','quiet-current'];
  for (const theme of themes) {
    // Explicitly declared fixture setup, not an Appearance save or Audit claim.
    await fixture.db`UPDATE organizations SET internal_theme=${theme},internal_font_pair=${theme} WHERE id=${alpha}`;
    for (const [width,height] of [[1280,800],[320,844],...(theme==='ossie-pop'?[[640,400]]:[])]) {
      await browser('set','viewport',String(width),String(height)); await open('/?tab=projects');
      await browser('wait','--fn',`document.documentElement.dataset.ossieTheme===${JSON.stringify(theme)} && document.fonts.status==='loaded'`);
      expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
      await browser('screenshot',`${evidence}/theme-${theme}-${width}-navigation.png`);
      for (const [scope,selector] of [['navigation','.workspace-compact-rail nav,.workspace-compact-bottom'],['menu','.workspace-menu-dialog']] as const) {
        if(scope==='menu')await menu();
        await evaluate('Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>true)');
        await browser('screenshot',`${evidence}/theme-${theme}-${width}-${scope}.png`);
        const audit=JSON.parse(await browser('a11y','--selector',selector,'--tags','wcag2a,wcag2aa,wcag21aa','--json'));
        await Bun.write(`${evidence}/theme-${theme}-${width}-${scope}-axe.json`,JSON.stringify(audit,null,2));
        const result=audit.data??audit;
        expect(Array.isArray(result.violations)).toBe(true);expect(result.violations).toEqual([]);
        // Axe reports partial overlap for the opaque narrow bottom-sheet description.
        // Keep the raw incomplete and verify its actual
        // rendered foreground/background; any other incomplete remains a failure.
        for(const issue of result.incomplete) {
          expect(scope).toBe('menu');expect(issue.id).toBe('color-contrast');
          for(const node of issue.nodes)expect(node.html.includes('data-slot="dialog-description"')).toBe(true);
        }
        if(result.incomplete.length) {
          const proof=await evaluate(`(() => {const popup=document.querySelector('.workspace-menu-dialog'),description=popup.querySelector('[data-slot=dialog-description]'),fg=getComputedStyle(description),bg=getComputedStyle(popup);const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');function rgba(color){context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);return Array.from(context.getImageData(0,0,1,1).data)}function lum(rgb){return rgb.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0)}const foreground=rgba(fg.color),background=rgba(bg.backgroundColor),a=lum(foreground),b=lum(background),bounds=description.getBoundingClientRect().toJSON(),popupBounds=popup.getBoundingClientRect().toJSON();return {foreground,background,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),opacity:fg.opacity,popupOpacity:bg.opacity,bounds,popupBounds,visible:bounds.left>=0&&bounds.right<=innerWidth&&bounds.top>=0&&bounds.bottom<=innerHeight&&bounds.left>=popupBounds.left&&bounds.right<=popupBounds.right&&bounds.top>=popupBounds.top&&bounds.bottom<=popupBounds.bottom};})()`);
          await Bun.write(`${evidence}/theme-${theme}-${width}-${scope}-manual-contrast.json`,JSON.stringify(proof,null,2));
          expect(proof.foreground[3]).toBe(255);expect(proof.background[3]).toBe(255);expect(proof.opacity).toBe('1');expect(proof.popupOpacity).toBe('1');expect(proof.visible).toBe(true);expect(proof.contrast).toBeGreaterThanOrEqual(4.5);
        }
        if(scope==='menu') {expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);await browser('screenshot',`${evidence}/theme-${theme}-${width}-menu.png`);await browser('press','Escape');await menuAbsent();}
      }
    }
    console.info('Workspace shell theme verified',theme);
  }
  await fixture.db`UPDATE organizations SET internal_theme='ossie-pop',internal_font_pair='ossie-pop' WHERE id=${alpha}`;
  await unchangedAppearance();
},240000);
