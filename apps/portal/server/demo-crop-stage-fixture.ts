import * as Y from 'yjs';
import {expect} from 'bun:test';
import {nativeCropGesture} from './crop-stage-native';
import { buildCaptureDraft, createDemoCta, createDemoGuide, createDemoHighlight, createDemoTextNote, createId, decodeDraft } from '@ossie/shared';

export const stageCrop183 = { x: .25, y: .25, width: .5, height: .4 };
/** Initial saved-source fixture only; this does not claim UI authoring or Save. */
export function croppedStageSeed(assetId: string, width: number, height: number, partialNoteY = .55) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, buildCaptureDraft('demo', `Crop183 ${width}×${height}`, 'Original source geometry retained', [{
      assetId, width, height, instruction: 'Crop183 captured Screen', altText: 'Four source quadrants and a central source label', sourceUrl: null, click: { x: .1, y: .1 },
    }]).state);
    const initial = decodeDraft(Y.encodeStateAsUpdate(doc)); if (initial.kind !== 'demo') throw Error('Expected Demo');
    const screenId = initial.chapters[0]!.screens[0]!.id, excludedGuide = initial.chapters[0]!.screens[0]!.overlays[0]!.id;
    const guide = createId();
    createDemoGuide(doc, guide, { title: 'Visible Crop183 Guide', accessibleText: 'Visible Crop183 target', point: { x: .4, y: .6 }, destination: { type: 'finish' } }, { screenId, previousGuideId: excludedGuide, nextGuideId: null }, {});
    let previous = guide;
    const rects = {
      partial: { x: .2, y: .35, width: .3, height: .25 },
      outside: { x: .8, y: .8, width: .15, height: .15 },
      edge: { x: .75, y: .4, width: .2, height: .2 },
    };
    for (const [kind, rect] of Object.entries(rects)) {
      const ctaRect = kind === 'partial' ? { x:.2,y:.35,width:.3,height:.1 } : rect;
      const highlightRect = kind === 'partial' ? { x:.6,y:.48,width:.3,height:.12 } : rect;
      const noteRect = kind === 'partial' ? { x:.35,y:partialNoteY,width:.25,height:.2 } : rect;
      const cta = createId(); createDemoCta(doc, cta, { title: `${kind} Crop183 CTA`, accessibleText: `${kind} Crop183 CTA`, rect:ctaRect, destination: { type: 'finish' }, style: 'primary' }, { screenId, previousOverlayId: previous, nextOverlayId: null }, {}); previous = cta;
      const highlight = createId(); createDemoHighlight(doc, highlight, { title: `${kind} Crop183 Highlight`, tooltip: `${kind} original rectangle`, rect:highlightRect, style: 'outline', intensity: 'medium', color: 'primary' }, { screenId, previousOverlayId: previous, nextOverlayId: null }, {}); previous = highlight;
      const note = createId(); createDemoTextNote(doc, note, { title: `${kind} Crop183 Note`, rect:noteRect }, { screenId, previousOverlayId: previous, nextOverlayId: null }, {}); previous = note;
      const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
      const paragraph = (overlays.get(note)!.get('body') as Y.XmlFragment).get(0) as Y.XmlElement;
      const text = new Y.XmlText(); text.insert(0, `[${kind} complete Crop183 prose. Read original source.](https://example.com/crop183/${kind})`); paragraph.insert(0, [text]);
    }
    const screens = doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>;
    screens.get(screenId)!.set('crop', { ...stageCrop183 });
    const state = Y.encodeStateAsUpdate(doc), canonical = decodeDraft(state);
    return { state, canonical, screenId, guide, excludedGuide };
  } finally { doc.destroy(); }
}

/** Landmark pixels make a wrong source region visible in native screenshots. */
export function cropStagePattern(width: number, height: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#6845e5"/><rect x="${width/2}" width="${width/2}" height="${height/2}" fill="#f7b735"/><rect y="${height/2}" width="${width/2}" height="${height/2}" fill="#38a080"/><rect x="${width/2}" y="${height/2}" width="${width/2}" height="${height/2}" fill="#ea6686"/><text x="${width*.3}" y="${height*.4}" font-size="24" fill="white">Crop183 source ${width}×${height}</text></svg>`;
}

export function cropStageGeometryExpression() {
  return `(()=>{const viewport=document.querySelector('.demo-screen-image'),image=viewport.querySelector('img'),style=getComputedStyle(viewport),r=viewport.getBoundingClientRect(),i=image.getBoundingClientRect();return {viewport:r.toJSON(),image:i.toJSON(),natural:{width:image.naturalWidth,height:image.naturalHeight},clip:{x:style.overflowX,y:style.overflowY},scroll:{left:viewport.scrollLeft,top:viewport.scrollTop},pageOverflow:document.documentElement.scrollWidth>innerWidth,guide:(()=>{const point=viewport.querySelector('[aria-label=\"Guide 2: Visible Crop183 target\"] .demo-guide-point');return point?.getBoundingClientRect().toJSON()})(),partial:{cta:viewport.querySelector('[aria-label="partial Crop183 CTA"]')?.getBoundingClientRect().toJSON(),highlight:viewport.querySelector('[aria-label="Select Highlight: partial Crop183 Highlight"]')?.closest('.demo-highlight-target').querySelector('.demo-highlight-rectangle').getBoundingClientRect().toJSON(),note:Array.from(viewport.querySelectorAll('.demo-text-note-caption')).find(node=>node.textContent.includes('partial Crop183 Note'))?.getBoundingClientRect().toJSON()},rectangles:Array.from(viewport.querySelectorAll('.demo-cta-button,.demo-highlight-target,.demo-text-note-caption')).map(node=>({text:node.getAttribute('aria-label')||node.textContent,rect:node.getBoundingClientRect().toJSON()})),links:Array.from(viewport.querySelectorAll('a')).map(a=>({href:a.getAttribute('href'),text:a.textContent,rect:a.getBoundingClientRect().toJSON()}))}})()`;
}

/** Native focus diagnostics use literal painted bounds, not production helpers. */
export function cropStageFocusExpression(pin = false) {
  return `(()=>{
    const plane=document.querySelector('.demo-screen-source-plane'),crop=document.querySelector('.demo-screen-image');
    const fallback=document.querySelector('[aria-label="Screen stage viewport"]'),active=document.activeElement;
    const link=plane.querySelector('a[href="https://example.com/crop183/partial"]'),body=link.closest('.demo-text-note-body');
    const name=body.previousElementSibling,bounds=crop.getBoundingClientRect();
    ${pin ? 'globalThis.__ossieCrop183FocusLink=link;' : ''}
    const identity=node=>node?{tag:node.tagName,id:node.id,role:node.getAttribute('role'),label:node.getAttribute('aria-label'),href:node.getAttribute('href'),tabindex:node.getAttribute('tabindex'),tabIndex:node.tabIndex,text:node.textContent.slice(0,120),inSourcePlane:plane.contains(node),isFallback:node===fallback,rects:Array.from(node.getClientRects()).map(rect=>rect.toJSON())}:null;
    return {active:identity(active),link:identity(link),body:identity(body),name:identity(name),
      linkIsOriginal:link===globalThis.__ossieCrop183FocusLink,
      linkVisible:Array.from(link.getClientRects()).some(rect=>Math.min(rect.right,bounds.right)>Math.max(rect.left,bounds.left)&&Math.min(rect.bottom,bounds.bottom)>Math.max(rect.top,bounds.top)),
      bodyScroll:{left:body.scrollLeft,top:body.scrollTop},crop:bounds.toJSON(),cropScroll:{left:crop.scrollLeft,top:crop.scrollTop},
      source:plane.getBoundingClientRect().toJSON(),documentScroll:{x:scrollX,y:scrollY},activeIsLink:active===link,activeIsName:active===name};
  })()`;
}

/** Native pointer input on the full-source inline canvas; no UI state is injected. */
export async function drawInlineNativeCrop(
  browser:(...args:string[])=>Promise<string>,evaluate:(source:string)=>Promise<any>,
  candidate:{x:number;y:number;width:number;height:number},
) {
  if(await evaluate(`!!document.querySelector('.demo-crop-editor .crop-selection')`))
    await browser('find','role','button','click','--name','Remove crop','--exact');
  await browser('scrollintoview','.demo-crop-editor .crop-stage');
  const bounds=await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(document.querySelector('.demo-crop-editor .crop-stage').getBoundingClientRect().toJSON()))))`);
  const {from,to,crop}=nativeCropGesture(bounds,candidate);
  await browser('mouse','move',String(from.x),String(from.y));
  await browser('mouse','down','left');
  try {await browser('mouse','move',String(to.x),String(to.y));}
  finally {await browser('mouse','up','left');}
  const actual=await readInlineNativeCrop(evaluate);
  for(const key of ['x','y','width','height'] as const)expect(actual[key]).toBeCloseTo(crop[key],5);
  return crop;
}
export async function readInlineNativeCrop(evaluate:(source:string)=>Promise<any>) {
  return evaluate(`(()=>{const selection=document.querySelector('.demo-crop-editor .crop-selection');return selection?{x:parseFloat(selection.style.left)/100,y:parseFloat(selection.style.top)/100,width:parseFloat(selection.style.width)/100,height:parseFloat(selection.style.height)/100}:null})()`);
}
