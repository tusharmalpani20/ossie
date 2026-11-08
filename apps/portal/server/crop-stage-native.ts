import { expect } from 'bun:test';
import type { DocumentCrop } from '@ossie/shared';
type Browser = (...args: string[]) => Promise<string>;
type Evaluate = (source: string) => Promise<any>;
/** Native pointer input owns the candidate; DOM reads measure the resulting geometry. */
export async function drawNativeCrop(browser: Browser, evaluate: Evaluate, candidate: DocumentCrop) {
  if (await evaluate(`!!document.querySelector('.crop-selection')`)) await browser('click','.demo-crop-local-actions button:nth-child(2)');
  await browser('scrollintoview','.demo-crop-source .crop-stage');
  const bounds = await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(document.querySelector('.demo-crop-source .crop-stage').getBoundingClientRect().toJSON()))))`);
  const from = { x: bounds.left + bounds.width * candidate.x, y: bounds.top + bounds.height * candidate.y };
  const to = { x: bounds.left + bounds.width * (candidate.x + candidate.width), y: bounds.top + bounds.height * (candidate.y + candidate.height) };
  await browser('mouse','move',String(from.x),String(from.y)); await browser('mouse','down','left');
  try { await browser('mouse','move',String(to.x),String(to.y)); }
  finally { await browser('mouse','up','left'); }
  const actual = await readNativeCrop(evaluate);
  for (const key of ['x','y','width','height'] as const) expect(actual[key]).toBeCloseTo(candidate[key],5);
  return actual;
}
export async function readNativeCrop(evaluate: Evaluate): Promise<DocumentCrop> {
  return evaluate(`(()=>{const selection=document.querySelector('.crop-selection');return selection?{x:parseFloat(selection.style.left)/100,y:parseFloat(selection.style.top)/100,width:parseFloat(selection.style.width)/100,height:parseFloat(selection.style.height)/100}:{x:0,y:0,width:1,height:1}})()`);
}
