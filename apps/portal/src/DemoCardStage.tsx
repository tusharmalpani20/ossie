import {IconButton} from '@ossie/ui/components/icon-button';
import {Settings2} from 'lucide-react';
import {useEffect,useId,useRef,type ReactNode} from 'react';
import type {DemoCardScreen} from '@ossie/shared';
import {Button,buttonVariants} from '@ossie/ui/components/button';
import {DocumentBodyRenderer} from './DocumentBodyRenderer';
import './demo-card-stage.css';

/** Cards render in normal flow and become ready without fetching image metadata. */
export function DemoCardStage({screen,onReady,selectedGuideId,onSelectGuide,onInspectGuide,playback,disabled,editor}: {
 editor?:{title:ReactNode;body:ReactNode};
 screen:DemoCardScreen;onReady?:(id:string,ready:boolean)=>void;selectedGuideId?:string|null;
 onSelectGuide?:(id:string)=>void;onInspectGuide?:(id:string)=>void;disabled?:boolean;
 playback?:{onActivate:(id:string)=>void;onSelect:(id:string)=>void;externalUrl?:(id:string)=>string|null};
}) {
 const heading=useId(),action=screen.overlays[0],url=playback?.externalUrl?.(action.id),readyCallback=useRef(onReady);
 readyCallback.current=onReady;
 useEffect(()=>{
  // The parent resets readiness when the selected Screen changes. Report after
  // that reset, without restarting on every inline callback render.
  const frame=requestAnimationFrame(()=>readyCallback.current?.(screen.id,true));
  return()=>{cancelAnimationFrame(frame);readyCallback.current?.(screen.id,false);};
 },[screen.id]);
 const select=()=>{if(playback)playback.onSelect(action.id);else onSelectGuide?.(action.id);};
 return <section className="demo-card-stage" aria-labelledby={editor ? undefined : heading} aria-label={editor ? screen.title : undefined}>
  <div id={heading} className={editor ? "demo-card-inline-title" : undefined}>{editor ? editor.title : <h2>{screen.title}</h2>}</div>
  <div className="demo-card-stage-body">{editor ? editor.body : <DocumentBodyRenderer body={screen.body}/>}</div>
  {url&&<div className="demo-card-external-destination"><p>External destination · Opens a new tab</p><p>Destination: {url}</p></div>}
  {!playback&&!onSelectGuide?<span className={buttonVariants({variant:action.style==='neutral'?'neutral':'default'})}>{action.title}</span>:<Button variant={action.style==='neutral'?'neutral':'default'} disabled={disabled}
   aria-label={url?`${action.accessibleText} · Opens a new tab`:action.accessibleText} aria-pressed={playback?undefined:selectedGuideId===action.id}
   onFocus={select} onClick={url?select:playback?()=>playback.onActivate(action.id):select}
   onDoubleClick={()=>{if(!playback&&!disabled)onInspectGuide?.(action.id);}}
   {...(url?{nativeButton:false,render:<a href={disabled?undefined:url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"/>}:{})}>
   {action.title}
  </Button>}
  {!playback&&onInspectGuide&&selectedGuideId===action.id&&<IconButton label="CTA settings" variant="neutral" disabled={disabled} onClick={()=>onInspectGuide(action.id)}><Settings2 /></IconButton>}
 </section>;
}
