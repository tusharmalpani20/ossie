import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Settings2, X } from 'lucide-react';
import type { DemoGuide, DemoGuideAppearance } from '@ossie/shared';
import type { GuidePoint } from './demo-guide-position';
import { layoutGuideBubble } from './demo-guide-bubble-layout';
import './demo-guide-bubble-editor.css';
import { DemoGuideBody } from './DemoGuideBody';

/** Private authoring preview; preferred placement adapts without mutating the target. */
export function DemoGuideBubble({guide,point,appearance,proposed,onFit,editor,onSettings,onDismiss,disabled,settingsDisabled,actionSummary}:{guide:DemoGuide;point:GuidePoint;appearance:DemoGuideAppearance;proposed:boolean;onFit:(adjusted:boolean,overlapsTarget:boolean,clipped:boolean)=>void;editor?:ReactNode;onSettings?:()=>void;onDismiss?:()=>void;disabled?:boolean;settingsDisabled?:boolean;actionSummary?:string}){
  const bubble=useRef<HTMLDivElement>(null);
  const [size,setSize]=useState({width:0,height:0,bubbleWidth:0,bubbleHeight:0});
  useLayoutEffect(()=>{
    const element=bubble.current,stage=element?.parentElement;
    if(!element||!stage)return;
    const measure=()=>{
      // Measure full content even when the fitted viewport scrolls; otherwise height can oscillate.
      const next={width:stage.clientWidth,height:stage.clientHeight,bubbleWidth:element.offsetWidth,bubbleHeight:element.scrollHeight+element.offsetHeight-element.clientHeight};
      setSize(previous=>Object.keys(next).every(key=>previous[key as keyof typeof next]===next[key as keyof typeof next])?previous:next);
    };
    const observer=new ResizeObserver(measure);observer.observe(stage);observer.observe(element);measure();
    return()=>observer.disconnect();
  },[guide.id,guide.title,guide.body,!!editor]);
  const ready=size.width>16&&size.height>16&&size.bubbleWidth>0&&size.bubbleHeight>0;
  const layout=ready?layoutGuideBubble(size,point,{width:size.bubbleWidth,height:size.bubbleHeight},appearance.placement):null;
  const edge=layout?{x:Math.min(layout.left+layout.width,Math.max(layout.left,layout.target.x)),y:Math.min(layout.top+layout.height,Math.max(layout.top,layout.target.y))}:null;
  // Fit explanations live outside the bubble so they cannot change its measured bounds.
  useEffect(()=>{onFit(layout?.adjusted??false,layout?.overlapsTarget??false,layout?.clipped??false);},[layout?.adjusted,layout?.overlapsTarget,layout?.clipped,onFit]);
  return <>
    {layout&&edge&&appearance.pointerVisible&&!layout.overlapsTarget&&<svg className="demo-guide-bubble-pointer" viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true"><line x1={edge.x} y1={edge.y} x2={layout.target.x} y2={layout.target.y} /></svg>}
    <div ref={bubble} className={`demo-guide-bubble${editor ? ' demo-guide-bubble-editor' : ''}`} role="region" tabIndex={0} aria-label={`Guide instruction: ${guide.title}${proposed?' · Unsaved local appearance':''}`} style={{left:layout?.left??8,top:layout?.top??8,maxHeight:layout?.height,visibility:ready?'visible':'hidden'}}
      onPointerDownCapture={event => {
        // Keep Markdown's blur preview from moving an action before its click.
        if (event.button === 0 && (event.target as HTMLElement).closest('.demo-guide-bubble-editor-actions, .demo-guide-bubble-dismiss')) event.preventDefault();
      }}>
      {editor ? <>{onSettings && <div className="demo-guide-bubble-editor-actions"><IconButton density="compact" variant="neutral" label="Guide settings" disabled={settingsDisabled??disabled} onClick={onSettings}><Settings2 aria-hidden="true" /></IconButton></div>}{onDismiss && <div className="demo-guide-bubble-dismiss"><IconButton density="compact" label="Close Guide" variant="neutral" disabled={disabled} onClick={onDismiss}><X /></IconButton></div>}{editor}{actionSummary && <p className="demo-guide-action-summary">On click → {actionSummary}</p>}</> : <><strong>{guide.title}</strong>{guide.body&&<DemoGuideBody body={guide.body} />}</>}
    </div>
  </>;
}
