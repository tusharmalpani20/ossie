import { expect } from 'bun:test';

type NativeHeaderContext = {
  browser: (...args: string[]) => Promise<string>;
  evaluate: (code: string) => Promise<any>;
  kind: 'document' | 'demo';
  evidencePrefix: string;
};

/** Real App scroll/focus operations; this helper does not change page layout. */
export async function persistentEditorHeader({ browser, evaluate, kind, evidencePrefix }: NativeHeaderContext) {
  const name = kind === 'document' ? 'Document' : 'Demo';
  const scope = `[aria-label="${name} editor header"]`;
  await browser('scroll', 'up', '10000');
  const initial = await evaluate(`(() => {
    const header = document.querySelector('${scope}');
    return { title: header.querySelector('h1').textContent.trim(),
      status: document.querySelector('.draft-editor [role=status]').textContent.trim() };
  })()`);
  await browser('scroll', 'down', '2000');
  const state = await evaluate(`(() => {
    const header = document.querySelector('${scope}'), rect = header.getBoundingClientRect();
    return { scroll: scrollY, rect: rect.toJSON(), height: innerHeight,
      title: header.querySelector('h1').textContent.trim(), text: header.textContent,
      summary:header.querySelector('.draft-editor-header-summary')?.textContent,headerAnnouncers:header.querySelectorAll('[role=status]').length,
      announcers: document.querySelectorAll('.draft-editor-status[role=status]').length,
      status: document.querySelector('.draft-editor [role=status]').textContent.trim() };
  })()`);
  await Bun.write(`${evidencePrefix}-${kind}-desktop.json`, JSON.stringify(state, null, 2));
  await browser('screenshot', `${evidencePrefix}-${kind}-desktop.png`);
  expect(state.scroll).toBeGreaterThan(0);
  expect(state.rect.top >= 0 && state.rect.bottom <= state.height).toBe(true);
  expect(state.title).toBe(initial.title);
  expect(state.status).toBe(initial.status);
  expect(state.text.includes(initial.status)).toBe(true);expect(state.summary).toBe(state.status);expect(state.headerAnnouncers).toBe(0);
  expect(state.announcers).toBe(1);
  await evaluate(`window.header144=document.querySelector('${scope}');window.more144=window.header144.querySelector('[aria-label="More ${name} actions"]');true`);
  await browser('snapshot','-i');await browser('focus',`[aria-label="More ${name} actions"]`);await browser('press','Enter');
  await browser('wait','--fn',"document.activeElement?.getAttribute('role')==='menuitem'");
  const menu=await evaluate(`(() => {const item=document.activeElement,r=item.getBoundingClientRect();return {rect:r.toJSON(),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('[role=menuitem]')===item}})()`);
  expect(menu.hit).toBe(true);await browser('screenshot',`${evidencePrefix}-${kind}-menu.png`);
  await browser('press','Escape');await browser('wait','--fn',"document.activeElement===window.more144&&!document.querySelector('[role=menu]')");
  await browser('press','Tab');
  expect(await evaluate("document.activeElement.textContent.trim()")).toBe(`Preview ${name}`);
  const tab=await evaluate(`({target:document.activeElement.getBoundingClientRect().toJSON(),bar:document.querySelector('${scope}').getBoundingClientRect().toJSON(),scroll:scrollY})`);
  await Bun.write(`${evidencePrefix}-${kind}-tab.json`,JSON.stringify(tab,null,2));
  expect(tab.target.top>=tab.bar.top&&tab.target.bottom<=tab.bar.bottom&&tab.bar.top>=0&&tab.bar.bottom<=state.height).toBe(true);
  await browser('focus',`[aria-label="More ${name} actions"]`);await browser('press','Enter');
  await browser('wait','--fn',"document.activeElement?.getAttribute('role')==='menuitem'");
  await browser('snapshot','-i');await browser('find','role','menuitem','click','--name',`Duplicate saved ${name}`,'--exact');
  await browser('wait','--fn',"document.querySelectorAll('[role=dialog]').length===1&&!document.querySelector('[role=menu]')&&!!document.activeElement?.closest('[role=dialog]')");
  const dialog=await evaluate("(() => {const d=document.querySelector('[role=dialog]'),r=d.getBoundingClientRect();return {rect:r.toJSON(),hit:!!document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('[role=dialog]')}})()");
  expect(dialog.hit).toBe(true);await browser('screenshot',`${evidencePrefix}-${kind}-dialog.png`);
  await browser('snapshot','-i');await browser('find','role','button','click','--name','Cancel','--exact');
  await browser('wait','--fn',"document.activeElement===window.more144&&!document.querySelector('[role=dialog]')");
  for(const width of [390,320]) {
    await browser('set','viewport',String(width),'844');await browser('scroll','down','2000');
    const narrow=await evaluate(`(() => {const header=document.querySelector('${scope}');return {same:header===window.header144&&header.querySelector('[aria-label="More ${name} actions"]')===window.more144,
      position:getComputedStyle(header).position,rect:header.getBoundingClientRect().toJSON(),overflow:document.documentElement.scrollWidth>innerWidth,
      clearance:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--draft-editor-top-clearance'))||0}})()`);
    expect(narrow.same).toBe(true);expect(narrow.position).toBe('static');expect(narrow.rect.bottom<=0).toBe(true);
    expect(narrow.clearance).toBe(0);expect(narrow.overflow).toBe(false);
    await Bun.write(`${evidencePrefix}-${kind}-${width}.json`,JSON.stringify(narrow,null,2));
    await browser('screenshot',`${evidencePrefix}-${kind}-${width}.png`);
  }
  await browser('set','viewport','1280','800');await browser('scroll','down','2000');
  await browser('wait','--fn',`document.querySelector('${scope}').getBoundingClientRect().top>=0`);
  expect(await evaluate(`document.querySelector('${scope}')===window.header144`)).toBe(true);
}

/** Check an actual focused editor target against its measured desktop header. */
export const focusedHeaderClearance = `(() => {
  const header=document.querySelector('.draft-editor-header'), target=document.activeElement;
  const bar=header.getBoundingClientRect(), rect=target.getBoundingClientRect();
  return {bar:bar.toJSON(),target:rect.toJSON(),clearance:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--draft-editor-top-clearance'))||0,
    clear:innerWidth<1050||rect.top>=bar.bottom,position:getComputedStyle(header).position};
})()`;

/** Read-only evidence for real route disposal, rather than manipulating styles. */
export async function retiredHeaderClearance(evaluate: NativeHeaderContext['evaluate']) {
  const state=await evaluate(`({headers:document.querySelectorAll('.draft-editor-header').length,
    clearance:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--draft-editor-top-clearance'))||0})`);
  expect(state.headers).toBe(0);expect(state.clearance).toBe(0);
}

/** Actual disconnected editor status expands in normal flow, below its bar. */
export async function expandedHeaderRecovery({browser,evaluate,kind,evidencePrefix}:NativeHeaderContext) {
  await browser('set','viewport','1280','800');await browser('scroll','up','10000');
  const expression=`(() => {const bar=document.querySelector('.draft-editor-header'),details=document.querySelector('.draft-editor-header-details'),status=details.querySelector('[role=status]');return {
    bar:bar.getBoundingClientRect().toJSON(),details:details.getBoundingClientRect().toJSON(),position:getComputedStyle(details).position,
    summary:bar.querySelector('.draft-editor-header-summary').textContent,status:status.querySelector('strong').textContent,
    announcers:document.querySelectorAll('.draft-editor-status[role=status]').length,insideBar:bar.contains(status)}})()`;
  const initial=await evaluate(expression);
  expect(initial.summary).toBe(initial.status);expect(initial.announcers).toBe(1);expect(initial.insideBar).toBe(false);
  expect(initial.position).toBe('static');expect(initial.details.top>=initial.bar.bottom).toBe(true);
  await browser('scroll','down','2000');const scrolled=await evaluate(expression);
  expect(scrolled.bar.top>=0&&scrolled.bar.bottom<=800).toBe(true);
  await Bun.write(`${evidencePrefix}-${kind}-expanded.json`,JSON.stringify({initial,scrolled},null,2));
  await browser('screenshot',`${evidencePrefix}-${kind}-expanded.png`);
  await browser('set','viewport','390','844');await browser('scroll','up','10000');
}
