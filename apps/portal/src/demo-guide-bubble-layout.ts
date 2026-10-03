import type { GuidePoint } from './demo-guide-position';
type Size = { width: number; height: number };
export type GuideBubbleSide = 'top'|'right'|'bottom'|'left';
export type GuideBubblePlacement = GuideBubbleSide|'auto';
const sides:GuideBubbleSide[]=['top','right','bottom','left'];
const opposite:Record<GuideBubbleSide,GuideBubbleSide>={top:'bottom',right:'left',bottom:'top',left:'right'};
const inset=8, gap=26, minimumReadableHeight=52;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

/** Preferred sides adapt to available stage space; the source target never moves. */
export function layoutGuideBubble(stage:Size,point:GuidePoint,bubble:Size,placement:GuideBubblePlacement) {
  if(![stage.width,stage.height,bubble.width,bubble.height,point.x,point.y].every(Number.isFinite)||
    stage.width<=inset*2||stage.height<=inset*2||bubble.width<=0||bubble.height<=0||
    point.x<0||point.x>1||point.y<0||point.y>1||placement!=='auto'&&!sides.includes(placement))
    throw Error('The Guide bubble bounds are unavailable.');
  const width=Math.min(bubble.width,stage.width-inset*2);
  let height=Math.min(bubble.height,stage.height-inset*2);
  const target={x:point.x*stage.width,y:point.y*stage.height};
  const order=placement==='auto'?sides:[placement,opposite[placement],...sides.filter(side=>side!==placement&&side!==opposite[placement])];
  const candidates=order.map(side=>{
    const left=side==='left'?target.x-gap-width:side==='right'?target.x+gap:target.x-width/2;
    const top=side==='top'?target.y-gap-height:side==='bottom'?target.y+gap:target.y-height/2;
    const overflow=Math.max(0,inset-left)+Math.max(0,left+width+inset-stage.width)+
      Math.max(0,inset-top)+Math.max(0,top+height+inset-stage.height);
    return {side,left,top,overflow};
  });
  // Stable preference order breaks ties, so resizing does not arbitrarily flip sides.
  let chosen=candidates.reduce((best,next)=>next.overflow<best.overflow?next:best);
  const hadOverflow=chosen.overflow>0;
  let left=clamp(chosen.left,inset,stage.width-inset-width),top=clamp(chosen.top,inset,stage.height-inset-height);
  const overlaps=()=>target.x+22>left&&target.x-22<left+width&&target.y+22>top&&target.y-22<top+height;
  // When natural content cannot clear the target, a readable vertical scroll
  // viewport preserves the selected marker rather than clamping text over it.
  if(overlaps()) {
    for(const side of order) {
      if(side!=='top'&&side!=='bottom')continue;
      const available=side==='top'?target.y-gap-inset:stage.height-inset-target.y-gap;
      if(available<minimumReadableHeight)continue;
      height=Math.min(height,available);
      left=clamp(target.x-width/2,inset,stage.width-inset-width);
      top=side==='top'?target.y-gap-height:target.y+gap;
      chosen={side,left,top,overflow:0};
      break;
    }
  }
  return {left,top,width,height,side:chosen.side,clipped:height<bubble.height,
    adjusted:placement!=='auto'&&chosen.side!==placement||hadOverflow||width!==bubble.width||height!==bubble.height,
    target,overlapsTarget:overlaps()};
}
