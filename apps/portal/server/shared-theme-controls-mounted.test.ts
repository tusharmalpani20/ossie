import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';
import { assertDialogTitleClearance, dialogTitleClearanceExpression } from './dialog-title-clearance-fixture';

// Real shared components and generated CSS only. Literal theme scopes are a
// control contract fixture, not Organization appearance or app propagation proof.
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1',native=enabled?test:test.skip;
const themes=['midnight-signal','atelier','quiet-current','ossie-pop','confetti','citrus-field'];
const thin=new Set(['midnight-signal','atelier','quiet-current']);
const session=`ossie-shared-theme163-${crypto.randomUUID().slice(0,8)}`;
let harness:string,evidence:string,server:ReturnType<typeof Bun.serve>,browserStarted=false;
async function browser(...args:string[]){
  browserStarted=true;const result=await runFreshSourceProcess({command:['agent-browser','--session',session,...args],cwd:resolve('.'),env:{PATH:Bun.env.PATH??''},deadlineMs:30_000,maxBytes:2*1024*1024});
  if(result.exit)throw Error(`Shared controls163 ${args[0]}: ${result.stderr||result.stdout}`);return result.stdout;
}
async function evaluate(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function focus(role:string,name:string){
  const snapshot=await browser('snapshot','-i'),line=snapshot.split('\n').find(row=>row.includes(`${role} "${name}"`));
  const ref=line?.match(/\bref=(\w+)/)?.[1];if(!ref)throw Error(`Missing ${role} ${name}: ${snapshot}`);
  await browser('focus',`@${ref}`);
}
async function settle(selector:string){
  await browser('wait','--fn',`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||!e.getClientRects().length)return false;e.getBoundingClientRect();return !e.getAnimations({subtree:true}).some(a=>a.playState==='running'||a.pending)})()`);
}
async function closed(panel:string,trigger:string){
  await browser('wait','--fn',`(()=>{const t=document.querySelector(${JSON.stringify(trigger)});if(!t||t.getAttribute('aria-expanded')!=='false'||document.activeElement!==t)return false;const r=t.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(hit!==t&&!t.contains(hit))return false;return Array.from(document.querySelectorAll(${JSON.stringify(panel)})).every(e=>{if(!e.getClientRects().length)return true;for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return true;}return false;})})()`);
}
async function widths(selector:string,expected:number){
  const rows=await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)})).map(e=>{const s=getComputedStyle(e);return {slot:e.dataset.slot,tag:e.tagName,sides:[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth].map(parseFloat)}})`);
  expect(rows.length).toBeGreaterThan(0);for(const row of rows)expect(row.sides).toEqual([expected,expected,expected,expected]);return rows;
}
async function invalidColors(name:string,key:string){
  const diagnostic=await evaluate(`(()=>{const scope=document.querySelector('[data-scope="${name}"]'),probe=scope?.querySelector('[data-error-token-probe]');if(!scope||!probe)throw Error('Missing scoped semantic error probe');return {scope:${JSON.stringify(name)},tokenPresent:!!getComputedStyle(probe).getPropertyValue('--error').trim(),expected:getComputedStyle(probe).color,controls:Array.from(scope.querySelectorAll('[data-slot=input],[data-slot=textarea]')).map(e=>{const s=getComputedStyle(e);return {slot:e.dataset.slot,invalid:e.getAttribute('aria-invalid'),colors:[s.borderTopColor,s.borderRightColor,s.borderBottomColor,s.borderLeftColor]}})}})()`);
  // Persist actual browser-resolved colors before assertions: the intended RED
  // must identify the Textarea mismatch, rather than losing its evidence.
  await Bun.write(join(evidence,`${key}-${name.toLowerCase()}-invalid-colors.json`),JSON.stringify(diagnostic,null,2));
  expect(diagnostic.controls.map((control:any)=>control.slot)).toEqual(['input','textarea']);expect(diagnostic.tokenPresent).toBe(true);expect(diagnostic.expected).not.toBe('');
  for(const control of diagnostic.controls){expect(control.invalid).toBe('true');expect(control.colors).toEqual(Array(4).fill(diagnostic.expected));}
  return diagnostic;
}
async function focused(minimum=44){
  const state=await evaluate(`(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),s=getComputedStyle(e),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:e.getAttribute('aria-label')||e.textContent.trim(),role:e.getAttribute('role'),height:r.height,width:r.width,rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},viewport:{width:innerWidth,height:innerHeight,scrollY},visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,hit:e===h||e.contains(h),focusVisible:e.matches(':focus-visible'),outline:s.outline,shadow:s.boxShadow,overflow:document.documentElement.scrollWidth>innerWidth}})()`);
  await Bun.write(join(evidence,'last-focus.json'),JSON.stringify(state,null,2));
  expect(state).toMatchObject({visible:true,hit:true,overflow:false});expect(state.height).toBeGreaterThanOrEqual(minimum);return state;
}
beforeAll(async()=>{
  if(!enabled)return;
  harness=await mkdtemp('/tmp/ossie-shared-theme163-harness-');evidence=await mkdtemp('/tmp/ossie-shared-theme163-evidence-');
  await symlink(resolve('apps/portal/node_modules'),join(harness,'node_modules'));
  const shared=resolve('packages/ui/src/styles/globals.css');
  // The temporary fixture is outside globals.css's production @source paths.
  // Explicit source registration tests real generated caller border-0/4 utilities.
  // This control showcase reserves footer space so page scrolling can expose its last
  // trigger fully; it is not an application layout or Dialog scroll-restoration proof.
  await Bun.write(join(harness,'fixture.css'),`@import '${shared}';\n@source './fixture.tsx';\nbody{padding:16px 16px 96px}main{max-width:560px}section{display:grid;gap:12px;margin:16px 0;padding:12px;background:var(--background);color:var(--foreground)}.buttons{display:flex;flex-wrap:wrap;gap:10px}.choice-row{display:flex;align-items:center;gap:8px}h1,h2{font-family:var(--font-display)}p{margin:0}.caller-padding24{padding-right:24px}.caller-padding28{padding-right:28px}`);
  await Bun.write(join(harness,'fixture.tsx'),`
import React from 'react';import {createRoot} from 'react-dom/client';import './fixture.css';
import {IconButton} from '@ossie/ui/components/icon-button';import {SearchActionIcon} from '@ossie/ui/components/ossie-action-icons';
import {Button} from '@ossie/ui/components/button';import {Input} from '@ossie/ui/components/input';import {Textarea} from '@ossie/ui/components/textarea';
import {Checkbox} from '@ossie/ui/components/checkbox';import {RadioGroup,RadioGroupItem} from '@ossie/ui/components/radio-group';
import {Field} from '@ossie/ui/components/field';import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem,SelectSeparator} from '@ossie/ui/components/select';
import {Menu,MenuTrigger,MenuContent,MenuItem,MenuSeparator} from '@ossie/ui/components/menu';
import {Dialog,DialogTrigger,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogClose} from '@ossie/ui/components/dialog';
import {Tabs,TabsList,TabsTrigger,TabsContent} from '@ossie/ui/components/tabs';
import {Attachment,AttachmentMedia,AttachmentContent,AttachmentTitle,AttachmentActions,AttachmentAction} from '@ossie/ui/components/attachment';
const params=new URL(location.href).searchParams,rootTheme=params.get('theme'),preview=params.get('preview')||(['midnight-signal','atelier','quiet-current'].includes(rootTheme)?'ossie-pop':'midnight-signal');
function Scope({name,nested=false}){return <section data-scope={name} {...(nested?{'data-ossie-theme':preview,'data-ossie-font-pair':preview}:{})}>
<h2>{name} controls</h2><span data-error-token-probe aria-hidden="true" style={{color:'var(--error)',position:'absolute',width:0,height:0,overflow:'hidden'}}>Semantic error probe</span><div className="buttons"><Button aria-label={name+' ordinary'}>Ordinary</Button><Button className="border-0" aria-label={name+' border zero'}>Zero</Button><Button className="border-4" aria-label={name+' border four'}>Four</Button></div>
<Field id={name+'-input'} label={name+' invalid input'} error="Example required field"><Input id={name+'-input'} aria-invalid="true" aria-describedby={name+'-input-error'} /></Field>
<Field id={name+'-textarea'} label={name+' invalid textarea'} error="Example required description"><Textarea id={name+'-textarea'} aria-invalid="true" aria-describedby={name+'-textarea-error'} /></Field>
<div className="choice-row"><Checkbox aria-label={name+' checkbox'} /><span>{name} checkbox</span></div>
<RadioGroup aria-label={name+' radio choices'} defaultValue="first"><div className="choice-row"><RadioGroupItem value="first" aria-label={name+' first radio'}/><span>First</span><RadioGroupItem value="second" aria-label={name+' second radio'}/><span>Second</span></div></RadioGroup>
<Tabs defaultValue="first"><TabsList aria-label={name+' tabs'}><TabsTrigger value="first" aria-label={name+' first tab'}>First</TabsTrigger><TabsTrigger value="second" aria-label={name+' second tab'}>Second</TabsTrigger></TabsList><TabsContent value="first">First panel</TabsContent><TabsContent value="second">Second panel</TabsContent></Tabs>
<Attachment><AttachmentMedia>PNG</AttachmentMedia><AttachmentContent><AttachmentTitle>Literal attachment</AttachmentTitle></AttachmentContent><AttachmentActions><AttachmentAction aria-label={name+' attachment action'}>×</AttachmentAction></AttachmentActions></Attachment>
</section>}
function ClearanceApp(){const mode=params.get('clearance'),title='Captured click: Review the complete saved Guide position',heading=<DialogTitle className={mode==='padding24'?'caller-padding24':mode==='padding28'?'caller-padding28':undefined}>{title}</DialogTitle>;
return <main><h1>Dialog title contract</h1><Dialog><DialogTrigger render={<Button/>}>Open title fixture</DialogTrigger><DialogContent showCloseButton={mode!=='no-close'}>{mode==='header'||mode==='padding24'||mode==='padding28'?<DialogHeader>{heading}</DialogHeader>:heading}<DialogDescription>Full literal heading and separated dismissal control.</DialogDescription>
{mode==='nested'&&<section data-nested-preview><h3 data-slot="dialog-title">Nested preview section heading</h3><p>This inert preview slot is synthetic; it is not a second accessible DialogTitle.</p></section>}
<DialogClose render={<Button/>}>Done</DialogClose></DialogContent></Dialog></main>}
function SearchFields(){const [value,setValue]=React.useState('sample'),[submits,setSubmits]=React.useState(0);return <form onSubmit={e=>{e.preventDefault();setSubmits(n=>n+1)}}><Input aria-label="Controlled search" type="search" value={value} onChange={e=>setValue(e.target.value)}/><Input aria-label="Uncontrolled search" type="search" defaultValue="other"/><Input aria-label="Disabled search" type="search" value="disabled" disabled/><Input aria-label="Readonly search" type="search" value="readonly" readOnly/><output data-confirmed>{value}</output><output data-submits>{submits}</output><Button type="submit">Run search</Button></form>}
function App(){if(params.has('search-inputs'))return <SearchFields/>;if(params.has('tooltips'))return <div style={{padding:100,display:'flex',gap:40}}><IconButton label="Invite member"><SearchActionIcon/></IconButton><IconButton label="Search" variant="neutral"><SearchActionIcon/></IconButton></div>;if(params.has('clearance'))return <ClearanceApp/>;return <main><h1>Shared theme control contract</h1><p>Control-only fixture; no Organization or capture authority.</p><Scope name="Root"/><Scope name="Preview" nested/>
<section><Field id="root-select" label="Root select"><Select defaultValue="first"><SelectTrigger id="root-select"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="first">First choice</SelectItem><SelectSeparator/><SelectItem value="second">Second choice</SelectItem></SelectContent></Select></Field>
<Menu><MenuTrigger render={<Button/>}>Root menu</MenuTrigger><MenuContent><MenuItem>First command</MenuItem><MenuSeparator/><MenuItem>Second command</MenuItem></MenuContent></Menu>
<Dialog><DialogTrigger render={<Button/>}>Root dialog</DialogTrigger><DialogContent><DialogTitle>Shared dialog</DialogTitle><DialogDescription>Root theme portal; no nested-scope propagation claim.</DialogDescription><DialogClose render={<Button/>}>Done</DialogClose></DialogContent></Dialog></section></main>}
createRoot(document.getElementById('root')).render(<App/>);
`);
  await Bun.write(join(harness,'index.html'),'<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({configFile:false,root:harness,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/portal/node_modules/react'),'react-dom':resolve('apps/portal/node_modules/react-dom')}},build:{target:'esnext',outDir:join(harness,'dist'),assetsDir:'assets'}});
  server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){
    const url=new URL(request.url);
    if(/^\/assets\/[a-zA-Z0-9_.-]+$/.test(url.pathname))return new Response(Bun.file(join(harness,'dist',url.pathname)));
    const theme=url.searchParams.get('theme'),preview=url.searchParams.get('preview');if(!themes.includes(theme??'')||preview!==null&&!themes.includes(preview))return new Response('Unknown fixture theme',{status:404});
    const clearance=url.searchParams.get('clearance');if(clearance!==null&&!['direct','header','padding24','padding28','no-close','nested'].includes(clearance))return new Response('Unknown Dialog fixture',{status:404});
    const html=await Bun.file(join(harness,'dist/index.html')).text();
    return new Response(html.replace('<html>',`<html data-ossie-theme="${theme}" data-ossie-font-pair="${theme}">`),{headers:{'Content-Type':'text/html'}});
  }});
});
native('shared search clear updates controlled and uncontrolled values and returns input focus',async()=>{
  await browser('set','viewport','1280','800');
  await browser('open',server.url.origin+'/?search-inputs&theme=ossie-pop');
  await browser('wait','input[aria-label="Controlled search"]');
  expect(await evaluate(`document.querySelectorAll('button[aria-label="Clear search"]').length`)).toBe(2);
  await browser('focus','input[aria-label="Controlled search"]');await browser('press','Tab');
  expect(await evaluate(`document.activeElement.getAttribute('aria-label')`)).toBe('Clear search');
  await browser('press','Enter');
  await browser('wait','--fn',`document.querySelector('[data-confirmed]').textContent===''`);
  expect(await evaluate(`document.activeElement.getAttribute('aria-label')`)).toBe('Controlled search');
  expect(await evaluate(`document.querySelector('[data-submits]').textContent`)).toBe('0');
  await browser('click','.ossie-search-input:has(input[aria-label="Uncontrolled search"]) button');
  expect(await evaluate(`document.querySelector('input[aria-label="Uncontrolled search"]').value`)).toBe('');
  expect(await evaluate(`document.activeElement.getAttribute('aria-label')`)).toBe('Uncontrolled search');
  expect(await evaluate(`document.querySelectorAll('button[aria-label="Clear search"]').length`)).toBe(0);
  await browser('fill','input[aria-label="Controlled search"]','new query');await browser('press','Enter');
  await browser('wait','--fn',`document.querySelector('[data-submits]').textContent==='1'`);
},60_000);

native('icon action labels support center and edge pointer hover and keyboard',async()=>{
  await browser('set','viewport','1280','800');
  await browser('open',server.url.origin+'/?tooltips&theme=ossie-pop');
  for(const name of ['Invite member','Search']){
    const selector='button[aria-label="'+name+'"]';
    await browser('mouse','move','10','10');
    const before=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`);
    await browser('hover',selector);
    await browser('wait','--fn',`document.querySelector('[data-slot="tooltip-content"]')?.textContent===${JSON.stringify(name)}`);
    await browser('mouse','move','10','10');
    await browser('wait','--fn',`!document.querySelector('[data-slot="tooltip-content"]')`);
    // Hover one pixel inside the original edge, where translating buttons lost hover.
    await browser('mouse','move',String(before.x+1),String(before.y+before.height/2));
    await browser('wait','--fn',`document.querySelector('[data-slot="tooltip-content"]')?.textContent===${JSON.stringify(name)}`);
    await browser('mouse','move','10','10');
    await focus('button',name);
    await browser('wait','--fn',`document.querySelector('[data-slot="tooltip-content"]')?.textContent===${JSON.stringify(name)}`);
    await browser('press','Escape');
    await browser('wait','--fn',`!document.querySelector('[data-slot="tooltip-content"]')`);
  }
},60_000);

native('six shared theme border contracts, nested scopes, caller overrides and native panels',async()=>{
  const proof:unknown[]=[];
  try{for(const theme of themes)for(const viewport of [1280,320]){
    const expected=thin.has(theme)?1:2,preview=thin.has(theme)?2:1,key=`${theme}-${viewport}`;
    await browser('set','viewport',String(viewport),'900');await browser('open',`${server.url.origin}/?theme=${theme}`);
    await browser('wait','--text','Shared theme control contract');await evaluate('document.fonts.ready.then(()=>true)');
    const rows=[],colors=[];
    for(const [name,width] of [['Root',expected],['Preview',preview]] as const){
      const scope=`[data-scope="${name}"]`;colors.push(await invalidColors(name,key));
      const ordinaryRows=await widths(`${scope} button[aria-label="${name} ordinary"],${scope} [data-slot=input],${scope} [data-slot=textarea],${scope} [data-slot=tabs-list],${scope} [data-slot=tabs-trigger],${scope} [data-slot=attachment],${scope} [data-slot=attachment-media]`,width);expect(ordinaryRows).toHaveLength(8);rows.push(...ordinaryRows);
      await widths(`${scope} button[aria-label="${name} border zero"],${scope} [data-slot=attachment-action]`,0);
      await widths(`${scope} button[aria-label="${name} border four"]`,4);
      expect(await widths(`${scope} [data-slot=checkbox]>span,${scope} [data-slot=radio-group-item]>span`,width)).toHaveLength(3);
      expect(await evaluate(`Array.from(document.querySelectorAll('${scope} [data-slot=checkbox],${scope} [data-slot=radio-group-item]')).map(e=>{const r=e.getBoundingClientRect();return [r.width,r.height]})`)).toEqual([[44,44],[44,44],[44,44]]);
      await focus('checkbox',`${name} checkbox`);await browser('press','Space');const checkFocus=await focused();expect(checkFocus.focusVisible).toBe(true);
      expect(await evaluate(`document.querySelector('${scope} [data-slot=checkbox]').getAttribute('aria-checked')`)).toBe('true');
      await focus('radio',`${name} first radio`);await browser('press','ArrowRight');await focused();
      expect(await evaluate(`document.querySelector('${scope} [aria-label="${name} second radio"]').getAttribute('aria-checked')`)).toBe('true');
      // Tabs use manual activation: arrows move focus, Enter selects the panel.
      await focus('tab',`${name} first tab`);await browser('press','ArrowRight');expect((await focused()).name).toBe(`${name} second tab`);await browser('press','Enter');
      expect(await evaluate(`document.activeElement.getAttribute('aria-selected')`)).toBe('true');
      await browser('wait','--fn',`(()=>{const panels=Array.from(document.querySelectorAll('${scope} [role=tabpanel]')).filter(e=>e.getClientRects().length);return panels.length===1&&panels[0].textContent.trim()==='Second panel'})()`);
      expect(await evaluate(`Array.from(document.querySelectorAll('${scope} [role=tabpanel]')).filter(e=>e.getClientRects().length).map(e=>e.textContent.trim())`)).toEqual(['Second panel']);
    }
    // Portaled panels inherit the root tokens; nested inline scope is separate.
    await widths('[data-slot=select-trigger]',expected);await focus('combobox','Root select');await browser('press','Enter');await settle('[data-slot=select-content]');
    const selectRows=await widths('[data-slot=select-content],[data-slot=select-item]',expected);
    expect(await evaluate(`getComputedStyle(document.querySelector('[data-slot=select-separator]')).height`)).toBe('1px');
    await browser('screenshot',join(evidence,`${key}-select.png`));await browser('press','ArrowDown');await browser('press','Enter');
    await closed('[data-slot=select-content]','[data-slot=select-trigger]');expect((await focused()).role).toBe('combobox');
    expect(await evaluate(`document.querySelector('[data-slot=select-value]').textContent.trim()`)).toBe('second');
    await focus('button','Root menu');await browser('press','Enter');await settle('[data-slot=menu-content]');await browser('press','ArrowDown');
    const menuRows=await widths('[data-slot=menu-content],[data-slot=menu-item]',expected);await focused();
    expect(await evaluate(`getComputedStyle(document.querySelector('[data-slot=menu-separator]')).height`)).toBe('2px');
    await browser('screenshot',join(evidence,`${key}-menu.png`));await browser('press','Escape');await closed('[data-slot=menu-content]','[data-slot=menu-trigger]');expect((await focused()).name).toBe('Root menu');
    // Chromium's nearest-focus scroll can leave the bottom quarter pixel clipped.
    // Expose the trigger through the supported page-scroll operation; retain the guard.
    await browser('press','Tab');await browser('scroll','down','100');
    await browser('wait','--fn',`(()=>{const r=document.activeElement.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()`);
    expect((await focused()).name).toBe('Root dialog');
    await browser('press','Enter');await settle('[data-slot=dialog-content]');await widths('[data-slot=dialog-content]',expected);
    await focus('button','Done');await browser('press','Tab');const dialogFocus=await focused();expect(dialogFocus.focusVisible).toBe(true);
    expect(await evaluate(`!!document.activeElement.closest('[role=dialog]')`)).toBe(true);await browser('screenshot',join(evidence,`${key}-dialog.png`));
    await browser('press','Escape');await closed('[data-slot=dialog-content]','[data-slot=dialog-trigger]');expect((await focused()).name).toBe('Root dialog');
    await browser('screenshot',join(evidence,`${key}-controls.png`));proof.push({theme,viewport,expected,preview,rows,colors,selectRows,menuRows,dialogFocus});
  }
  // Additional inherited scopes: two-pixel Confetti/Citrus inside one-pixel
  // Midnight, reset by route rendering rather than live DOM token mutation.
  for(const preview of ['confetti','citrus-field']){
    await browser('set','viewport','320','900');await browser('open',`${server.url.origin}/?theme=midnight-signal&preview=${preview}`);
    await browser('wait','--text','Shared theme control contract');await evaluate('document.fonts.ready.then(()=>true)');
    const colors=[await invalidColors('Root',`nested-${preview}-320`),await invalidColors('Preview',`nested-${preview}-320`)];
    const root=await widths('[data-scope="Root"] button[aria-label="Root ordinary"]',1);
    const nested=await widths('[data-scope="Preview"] button[aria-label="Preview ordinary"],[data-scope="Preview"] [data-slot=input],[data-scope="Preview"] [data-slot=checkbox]>span,[data-scope="Preview"] [data-slot=radio-group-item]>span',2);
    expect(nested).toHaveLength(5);await focus('checkbox','Preview checkbox');await browser('press','Space');expect((await focused()).focusVisible).toBe(true);
    await browser('screenshot',join(evidence,`nested-${preview}-320.png`));proof.push({rootTheme:'midnight-signal',preview,viewport:320,root,nested,colors});
  }
  await Bun.write(join(evidence,'proof.json'),JSON.stringify({controlOnly:true,portalScope:'root',proof},null,2));}
  catch(error){if(browserStarted){
    await Bun.write(join(evidence,'failure-geometry.json'),JSON.stringify(await evaluate(`(()=>{const e=document.activeElement,r=e.getBoundingClientRect();return {name:e.getAttribute('aria-label')||e.textContent.trim(),rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},viewport:{width:innerWidth,height:innerHeight},scrollY,scrollHeight:document.documentElement.scrollHeight,maxScroll:document.documentElement.scrollHeight-innerHeight,bodyBottomPadding:getComputedStyle(document.body).paddingBottom}})()`),null,2));
    await Bun.write(join(evidence,'failure.snapshot.txt'),await browser('snapshot'));await browser('screenshot',join(evidence,'failure.png'));
  }throw error;}
},180000);
native('Dialog literal title clears Close across immediate structures and caller padding',async()=>{
  const title='Captured click: Review the complete saved Guide position',proof=[];
  // The nested case is an inert preview heading carrying a slot marker. It
  // catches descendant selector leakage without registering a second DialogTitle.
  for(const theme of themes)for(const viewport of [1280,320])for(const mode of ['direct','header','padding24','padding28','no-close','nested']){
    const key=`title179-${theme}-${viewport}-${mode}`;
    await browser('set','viewport',String(viewport),'900');await browser('open',`${server.url.origin}/?theme=${theme}&clearance=${mode}`);
    await browser('wait','--text','Dialog title contract');await evaluate('document.fonts.ready.then(()=>true)');
    await focus('button','Open title fixture');await browser('press','Enter');await settle('[role=dialog]');
    const value=await evaluate(dialogTitleClearanceExpression(`document.querySelector('[role=dialog]')`));
    const caller=await evaluate(`(()=>{const d=document.querySelector('[role=dialog]'),heading=d.querySelector('[data-slot=dialog-title]'),nested=d.querySelector('[data-nested-preview] [data-slot=dialog-title]');return {padding:getComputedStyle(heading).paddingRight,margin:getComputedStyle(heading).marginRight,nestedMargin:nested?getComputedStyle(nested).marginRight:null,fontsReady:document.fonts.status==='loaded'}})()`);
    await Bun.write(join(evidence,`${key}.json`),JSON.stringify({value,caller},null,2));await browser('screenshot',join(evidence,`${key}.png`));
    assertDialogTitleClearance(value,title,mode!=='no-close');expect(caller.fontsReady).toBe(true);
    expect(caller.padding).toBe(mode==='padding24'?'24px':mode==='padding28'?'28px':'0px');
    if(mode==='no-close')expect(caller.margin).toBe('0px');if(mode==='nested')expect(caller.nestedMargin).toBe('0px');
    await focus('button',mode==='no-close'?'Done':'Close');await focused();await browser('press',mode==='header'?'Escape':'Enter');
    await browser('wait','--fn',`!document.querySelector('[role=dialog]')&&document.activeElement?.textContent.trim()==='Open title fixture'`);
    expect((await focused()).name).toBe('Open title fixture');proof.push({theme,viewport,mode});
  }
  await Bun.write(join(evidence,'proof179.json'),JSON.stringify({scope:'Shared Dialog contract only; synthetic inert nested preview slot; no app authority or busy-state simulation',proof},null,2));
},300000);
afterAll(async()=>{
  if(!enabled)return;
  try{if(browserStarted)await browser('close');}finally{server?.stop(true);if(harness)await rm(harness,{recursive:true,force:true});}
  console.info('Closed shared theme163 control fixture',JSON.stringify({session,harness,evidence}));
});
