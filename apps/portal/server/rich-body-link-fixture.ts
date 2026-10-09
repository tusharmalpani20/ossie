import { expect } from 'bun:test';

// Read the actual nested Link dialog; the surrounding inspector can remain open.
export const richBodyLinkGeometry = `(() => {
  const input=document.getElementById('document-body-link'),dialog=input?.closest('[role=dialog]');
  if(!input||!dialog)throw Error('Missing actual rich-body Link dialog');
  const label=dialog.querySelector('label[for="document-body-link"]'),error=document.getElementById('document-body-link-error'),r=dialog.getBoundingClientRect();
  const hit=node=>{if(!node)return null;const rect=node.getBoundingClientRect(),at=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);return at===node||node.contains(at)};
  const active=document.activeElement;
  return {active:{id:active.id,name:active.getAttribute('aria-label')||active.textContent.trim()},value:input.value,invalid:input.getAttribute('aria-invalid'),
    associated:input.getAttribute('aria-describedby')?.split(' ').includes(error?.id),label:label?.textContent,error:error?.textContent,
    bounds:{left:Math.max(0,r.left+dialog.clientLeft),right:Math.min(innerWidth,r.left+dialog.clientLeft+dialog.clientWidth),top:Math.max(0,r.top+dialog.clientTop),bottom:Math.min(innerHeight,r.top+dialog.clientTop+dialog.clientHeight)},
    rects:{label:label?.getBoundingClientRect().toJSON(),input:input.getBoundingClientRect().toJSON(),error:error?.getBoundingClientRect().toJSON()},
    hits:{label:hit(label),input:hit(input),error:hit(error)},overflow:document.documentElement.scrollWidth>innerWidth,
    dialogCount:document.querySelectorAll('[role=dialog]').length,viewport:{width:innerWidth,height:innerHeight},buttons:Array.from(dialog.querySelectorAll('button')).map(button=>({name:button.getAttribute('aria-label')||button.textContent.trim(),disabled:button.disabled,rect:button.getBoundingClientRect().toJSON()}))};
})()`;

export function assertRichBodyLinkInvalid(value: any, literal: string) {
  expect(value.value).toBe(literal); expect(value.invalid).toBe('true'); expect(value.associated).toBe(true);
  expect(value.label).toBe('Link address'); expect(value.error).toBe('Enter a complete http or https address.');
  expect(value.active.id).toBe('document-body-link');
  expect(value.overflow).toBe(false); expect(value.hits).toEqual({ label: true, input: true, error: true });
  expect(value.rects.input.width).toBeGreaterThanOrEqual(44); expect(value.rects.input.height).toBeGreaterThanOrEqual(44);
  for (const rect of Object.values(value.rects) as { left: number; right: number; top: number; bottom: number }[]) {
    expect(rect.left).toBeGreaterThanOrEqual(value.bounds.left); expect(rect.right).toBeLessThanOrEqual(value.bounds.right);
    expect(rect.top).toBeGreaterThanOrEqual(value.bounds.top); expect(rect.bottom).toBeLessThanOrEqual(value.bounds.bottom);
  }
}

// Canonical expectation is independent of the editor's mark serialization.
export function richBodyWithLink(text: string, href: string) {
  return { type: 'doc' as const, content: [{ type: 'paragraph' as const, content: [{ type: 'text' as const, text,
    marks: [{ type: 'link' as const, attrs: { href, target: '_blank' as const, rel: 'noopener noreferrer nofollow' as const, class: null, title: null } }] }] }] };
}
