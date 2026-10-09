import { expect } from 'bun:test';

// Range rectangles identify character layout boxes rather than unused heading
// space. This is a browser layout oracle, not a font raster/contrast claim.
export function dialogTitleClearanceExpression(dialogExpression: string) {
  return `(() => {
    const dialog=${dialogExpression}; if(!dialog)throw Error('Missing actual Dialog');
    const title=Array.from(dialog.querySelectorAll('[data-slot="dialog-title"]')).find(node=>node.parentElement===dialog||node.parentElement?.parentElement===dialog&&node.parentElement.dataset.slot==='dialog-header');
    if(!title)throw Error('Missing immediate Dialog title');
    const close=Array.from(dialog.children).find(node=>node.dataset.slot==='dialog-close'&&node.textContent.trim()==='Close');
    const hit=(node,x,y)=>{const at=document.elementFromPoint(x,y);return at===node||node.contains(at)};
    const rect=node=>node.getBoundingClientRect().toJSON();
    const glyphs=[],walker=document.createTreeWalker(title,NodeFilter.SHOW_TEXT);let text;
    while(text=walker.nextNode()){let offset=0;for(const character of text.textContent){const start=offset;offset+=character.length;if(!character.trim())continue;const range=document.createRange();range.setStart(text,start);range.setEnd(text,offset);for(const r of range.getClientRects())if(r.width&&r.height)glyphs.push({character,rect:r.toJSON()});}}
    const c=close?.getBoundingClientRect(),style=getComputedStyle(title);
    return {title:title.textContent,popup:rect(dialog),titleRect:rect(title),glyphs,viewport:{width:innerWidth,height:innerHeight},overflow:document.documentElement.scrollWidth>innerWidth,
      titleStyle:{paddingRight:style.paddingRight,marginRight:style.marginRight},close:close?{rect:c.toJSON(),hits:[[c.left+c.width/2,c.top+c.height/2],[c.left+1,c.top+c.height/2],[c.right-1,c.top+c.height/2],[c.left+c.width/2,c.top+1],[c.left+c.width/2,c.bottom-1]].map(([x,y])=>hit(close,x,y))}:null};
  })()`;
}

type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number };
export type DialogTitleClearance = {
  title: string; popup: Rect; titleRect: Rect; glyphs: { character: string; rect: Rect }[];
  viewport: { width: number; height: number }; overflow: boolean;
  titleStyle: { paddingRight: string; marginRight: string }; close: { rect: Rect; hits: boolean[] } | null;
};
export function assertDialogTitleClearance(value: DialogTitleClearance, expectedTitle: string, hasClose = true) {
  expect(value.title).toBe(expectedTitle); expect(value.overflow).toBe(false);
  expect(value.glyphs.length).toBeGreaterThan(0); expect(!!value.close).toBe(hasClose);
  const close = value.close?.rect;
  // Assert the causal defect first: a meaningful glyph occupying the Close
  // target is stronger evidence than insufficient padding alone.
  const overlaps = value.glyphs.filter(({ rect }) => close && Math.min(rect.right, close.right) > Math.max(rect.left, close.left)
    && Math.min(rect.bottom, close.bottom) > Math.max(rect.top, close.top));
  expect(overlaps).toEqual([]);
  for (const { rect } of value.glyphs) {
    expect(rect.left).toBeGreaterThanOrEqual(Math.max(0, value.popup.left));
    expect(rect.right).toBeLessThanOrEqual(Math.min(value.viewport.width, value.popup.right));
    expect(rect.top).toBeGreaterThanOrEqual(Math.max(0, value.popup.top));
    expect(rect.bottom).toBeLessThanOrEqual(Math.min(value.viewport.height, value.popup.bottom));
    if (close && rect.bottom > close.top && rect.top < close.bottom) expect(rect.right).toBeLessThanOrEqual(close.left - 8);
  }
  if (close) {
    expect(close.width).toBeGreaterThanOrEqual(44); expect(close.height).toBeGreaterThanOrEqual(44);
    expect(close.left).toBeGreaterThanOrEqual(Math.max(0, value.popup.left)); expect(close.right).toBeLessThanOrEqual(Math.min(value.viewport.width, value.popup.right));
    expect(close.top).toBeGreaterThanOrEqual(Math.max(0, value.popup.top)); expect(close.bottom).toBeLessThanOrEqual(Math.min(value.viewport.height, value.popup.bottom));
    expect(value.close!.hits).toEqual([true, true, true, true, true]);
  }
}
