import type { DemoScreenshotScreen, DocumentCrop } from '@ossie/shared';
import { DemoCtaButton } from './DemoCtaButton';
import { DemoHighlightTarget } from './DemoHighlightTarget';
import { DemoTextNoteCaption } from './DemoTextNoteCaption';
import { intersectDemoCropRectangle } from './demo-crop-presentation';

/** Reuse the actual stage's original-plane presentation. Comparisons have no interaction. */
export function DemoCropOverlays({screen,crop=null}: {screen:DemoScreenshotScreen;crop?:DocumentCrop|null}) {
  const guides=screen.overlays.filter(overlay=>overlay.type==='guide');
  return <div className="demo-crop-overlay-layer" inert aria-hidden="true" data-demo-crop-overlay-plane>
    {screen.overlays.map(overlay=>{
      if(overlay.type==='guide'){
        if(crop&&(overlay.point.x<crop.x||overlay.point.x>crop.x+crop.width||overlay.point.y<crop.y||overlay.point.y>crop.y+crop.height))return null;
        return <span key={overlay.id} className="demo-crop-guide-point" style={{left:`${overlay.point.x*100}%`,top:`${overlay.point.y*100}%`}}>{guides.indexOf(overlay)+1}</span>;
      }
      if(!intersectDemoCropRectangle(overlay.rect,crop))return null;
      return overlay.type==='cta'?<DemoCtaButton key={overlay.id} cta={overlay}/>:overlay.type==='highlight'?<DemoHighlightTarget key={overlay.id} highlight={overlay}/>:<DemoTextNoteCaption key={overlay.id} note={overlay}/>;
    })}
  </div>;
}
