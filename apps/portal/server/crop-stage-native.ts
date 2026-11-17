import { expect } from 'bun:test';
import type { DocumentCrop } from '@ossie/shared';
type Browser = (...args: string[]) => Promise<string>;
type Evaluate = (source: string) => Promise<any>;
/** The installed CLI takes integer CSS pixels; calculate their source-space result independently. */
export function nativeCropGesture(bounds: {left:number;top:number;width:number;height:number}, candidate:DocumentCrop) {
  if (![bounds.left,bounds.top,bounds.width,bounds.height].every(Number.isFinite)||bounds.width<=0||bounds.height<=0)
    throw Error('Crop source must have finite positive painted bounds.');
  const from={x:Math.round(bounds.left+bounds.width*candidate.x),y:Math.round(bounds.top+bounds.height*candidate.y)};
  const to={x:Math.round(bounds.left+bounds.width*(candidate.x+candidate.width)),y:Math.round(bounds.top+bounds.height*(candidate.y+candidate.height))};
  const crop={x:(from.x-bounds.left)/bounds.width,y:(from.y-bounds.top)/bounds.height,width:(to.x-from.x)/bounds.width,height:(to.y-from.y)/bounds.height};
  if(crop.x<0||crop.y<0||crop.width<=0||crop.height<=0||crop.x+crop.width>1||crop.y+crop.height>1)
    throw Error('Integer crop gesture must remain within the source image.');
  return {from,to,crop};
}

/** Native pointer input owns the candidate; DOM reads measure the resulting geometry. */
export async function drawNativeCrop(browser: Browser, evaluate: Evaluate, candidate: DocumentCrop) {
  if (await evaluate(`!!document.querySelector('.crop-selection')`)) await browser('click','.demo-crop-local-actions button:nth-child(2)');
  await browser('scrollintoview','.demo-crop-source .crop-stage');
  const bounds = await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(document.querySelector('.demo-crop-source .crop-stage').getBoundingClientRect().toJSON()))))`);
  const {from,to,crop}=nativeCropGesture(bounds,candidate);
  await browser('mouse','move',String(from.x),String(from.y)); await browser('mouse','down','left');
  try { await browser('mouse','move',String(to.x),String(to.y)); }
  finally { await browser('mouse','up','left'); }
  const actual = await readNativeCrop(evaluate);
  for (const key of ['x','y','width','height'] as const) expect(actual[key]).toBeCloseTo(crop[key],5);
  return crop;
}
export async function readNativeCrop(evaluate: Evaluate): Promise<DocumentCrop> {
  return evaluate(`(()=>{const selection=document.querySelector('.crop-selection');return selection?{x:parseFloat(selection.style.left)/100,y:parseFloat(selection.style.top)/100,width:parseFloat(selection.style.width)/100,height:parseFloat(selection.style.height)/100}:{x:0,y:0,width:1,height:1}})()`);
}
