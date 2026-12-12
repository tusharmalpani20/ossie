import { expect } from 'bun:test';

type NativeHeaderContext = {
  browser: (...args: string[]) => Promise<string>;
  evaluate: (code: string) => Promise<any>;
  kind: 'document' | 'demo';
  evidencePrefix: string;
};

/** Read-only evidence for real route disposal, rather than manipulating styles. */
export async function retiredHeaderClearance(evaluate: NativeHeaderContext['evaluate']) {
  const state=await evaluate(`({headers:document.querySelectorAll('.draft-editor-header').length,
    clearance:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--draft-editor-top-clearance'))||0})`);
  expect(state.headers).toBe(0);expect(state.clearance).toBe(0);
}

/** Connection recovery has one visible status owner in each editor. */
export async function expandedHeaderRecovery({browser,evaluate,kind,evidencePrefix}:NativeHeaderContext) {
  await browser('set','viewport','1280','800');await browser('scroll','up','10000');
  const expression=`(() => {const bar=document.querySelector('.draft-editor-header'),details=document.querySelector('.draft-editor-header-details'),status=details.querySelector('.draft-editor-status[role=status]');return {
    bar:bar.getBoundingClientRect().toJSON(),details:details.getBoundingClientRect().toJSON(),position:getComputedStyle(details).position,
    summary:bar.querySelector('.draft-editor-header-summary')?.textContent??null,status:status.querySelector('strong').textContent,
    barText:bar.textContent,barAnnouncers:bar.querySelectorAll('[role=status]').length,
    recoveryEnabled:Array.from(status.querySelectorAll('button')).some(button=>!button.disabled),
    announcers:Array.from(document.querySelectorAll('.draft-editor-status[role=status]')).filter(node=>node.checkVisibility()&&!node.closest('[inert],[aria-hidden=true]')).length,insideBar:bar.contains(status)}})()`;
  const initial=await evaluate(expression);
  expect(initial.status.trim()).not.toBe('');
  expect(initial.recoveryEnabled).toBe(true);
  expect(initial.announcers).toBe(1);
  expect(initial.position).toBe('static');
  if (kind === 'document') {
    expect(initial.barText).toContain(initial.status);
    expect(initial.barAnnouncers).toBe(1);
    expect(initial.insideBar).toBe(true);
    expect(initial.details.top>=initial.bar.top && initial.details.bottom<=initial.bar.bottom).toBe(true);
  } else {
    expect(initial.barText).not.toContain(initial.status);
    expect(initial.barAnnouncers).toBe(0);
    expect(initial.insideBar).toBe(false);
    expect(initial.details.top>=initial.bar.bottom).toBe(true);
  }
  await browser('scroll','down','2000');const scrolled=await evaluate(expression);
  expect(scrolled.bar.top>=0&&scrolled.bar.bottom<=800).toBe(true);
  await Bun.write(`${evidencePrefix}-${kind}-expanded.json`,JSON.stringify({initial,scrolled},null,2));
  await browser('screenshot',`${evidencePrefix}-${kind}-expanded.png`);
  await browser('set','viewport','390','844');await browser('scroll','up','10000');
}
