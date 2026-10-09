import type { DemoScreenshotScreen, DocumentCrop } from '@ossie/shared';
import { intersectDemoCropRectangle } from './demo-crop-presentation';

export function DemoCropConsequences({screen,crop}: {screen:DemoScreenshotScreen;crop:DocumentCrop|null}) {
  return <section className="demo-crop-retained"><h3>Original and Overlays retained</h3><p>Original pixels, Overlay content and source positions stay unchanged. Only the screenshot viewport changes.</p>
    <ul>{screen.overlays.map(overlay=>{
      if(overlay.type==='guide'){
        const outside=!!crop&&(overlay.point.x<crop.x||overlay.point.x>crop.x+crop.width||overlay.point.y<crop.y||overlay.point.y>crop.y+crop.height);
        return <li key={overlay.id}>Guide “{overlay.title}”: X {overlay.point.x*100}%, Y {overlay.point.y*100}%. {outside?'Outside this crop; correct it before Publish.':'Inside this viewport.'}</li>;
      }
      const intersection=intersectDemoCropRectangle(overlay.rect,crop);
      const visible=!intersection?'Outside this viewport.':(!crop||overlay.rect.x>=crop.x&&overlay.rect.y>=crop.y&&overlay.rect.x+overlay.rect.width<=crop.x+crop.width&&overlay.rect.y+overlay.rect.height<=crop.y+crop.height)?'Inside this viewport.':'Partly clipped by this viewport.';
      return <li key={overlay.id}>{overlay.type==='text'?'Text note':overlay.type==='cta'?'CTA':'Highlight'} “{overlay.title}”: {visible} Full content stays in Overlay details.</li>;
    })}</ul>
  </section>;
}
