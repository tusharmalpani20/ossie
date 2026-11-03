import { useEffect, useRef, useState } from 'react';
import { documentStepImageDescription, type DocumentGif, type DocumentStep } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { DocumentAnnotatedImage } from './DocumentAnnotatedImage';
import { usePublicationAppearanceScope } from './PublicationAppearanceScope';
export type DocumentReaderMediaProps = {
    contentLanguage?: string;
    mediaUrl: (assetId: string, variant: 'original' | 'thumbnail') => string;
    onMediaFailure: (reason: unknown) => Promise<boolean>;
};
function retryUrl(url: string, retry: number) { return `${url}${url.includes('?') ? '&' : '?'}readerRetry=${retry}`; }

/** Protected media transport belongs to the caller; local viewing never changes an asset. */
export function DocumentReaderScreenshot({step, contentLanguage, mediaUrl, onMediaFailure, onZoomOpenChange, presentationAvailable=true}: DocumentReaderMediaProps & {step:DocumentStep; onZoomOpenChange?: (stepId:string, open:boolean)=>void; presentationAvailable?:boolean}) {
    const [failed,setFailed]=useState(false),[ready,setReady]=useState(false),[retry,setRetry]=useState(0),[zoom,setZoom]=useState(false);
    const trigger=useRef<HTMLButtonElement>(null),errorHeading=useRef<HTMLHeadingElement>(null),zoomChanged=useRef(onZoomOpenChange);
    zoomChanged.current=onZoomOpenChange;
    useEffect(()=>()=>{zoomChanged.current?.(step.id,false);},[step.id]);
    function changeZoom(open:boolean) { zoomChanged.current?.(step.id,open);setZoom(open); }
    if (!step.assetId) return null;
    const src=retryUrl(mediaUrl(step.assetId,'original'),retry);
    const failure=()=>{setFailed(true);setReady(false);changeZoom(false);void onMediaFailure(new Error('The protected screenshot could not be loaded.')).catch(()=>{});};
    return <div className="document-reader-screenshot" lang="en">
        {failed ? <div className="document-reader-media-error" role="status"><h4 ref={errorHeading} tabIndex={-1}>Screenshot unavailable · <span lang={contentLanguage}>{step.title}</span></h4><p lang={step.decorative ? undefined : contentLanguage}>{step.decorative ? 'Decorative screenshot.' : documentStepImageDescription(step)}</p><p>The saved reference and instructions are retained.</p>
            <Button variant="neutral" onClick={()=>{setFailed(false);setReady(false);setRetry(value=>value+1);}}>Retry screenshot</Button></div>
            : <><DocumentAnnotatedImage src={src} annotations={step.annotations} crop={step.crop} altText={documentStepImageDescription(step)} decorative={step.decorative} contentLanguage={contentLanguage} onLoad={()=>setReady(true)} onError={failure} />
                {!ready && <p role="status">Loading screenshot…</p>}
                <Button ref={trigger} variant="neutral" disabled={!ready} onClick={()=>changeZoom(true)}><span>Zoom screenshot: <span lang={contentLanguage}>{step.title}</span></span></Button></>}
        {zoom && presentationAvailable && <ScreenshotZoom step={step} contentLanguage={contentLanguage} src={src} onError={failure} onClose={()=>changeZoom(false)} finalFocus={()=>trigger.current??errorHeading.current} />}
    </div>;
}
function ScreenshotZoom({step,contentLanguage,src,onError,onClose,finalFocus}:{step:DocumentStep;contentLanguage?:string;src:string;onError:()=>void;onClose:()=>void;finalFocus:()=>HTMLElement|null}) {
    const appearanceScope=usePublicationAppearanceScope();
    const [scale,setScale]=useState(125),[base,setBase]=useState(0),[dimensions,setDimensions]=useState<{width:number;height:number}|null>(null);
    const viewport=useRef<HTMLDivElement>(null),heading=useRef<HTMLHeadingElement>(null),drag=useRef<{x:number;y:number;left:number;top:number}|null>(null),initialPan=useRef(false);
    // Dialog content can attach after the initial effect. Image load supplies
    // another attachment boundary before zoom width or initial pan is computed.
    useEffect(()=>{const element=viewport.current;if(!element)return;setBase(element.clientWidth);const observer=new ResizeObserver(()=>setBase(element.clientWidth));observer.observe(element);return()=>observer.disconnect();},[dimensions]);
    useEffect(()=>{
        const element=viewport.current;if(!element||!dimensions||!base||initialPan.current)return;
        // Start with the first relevant annotation near the viewport center.
        const crop=step.crop??{x:0,y:0,width:1,height:1};
        const mark=step.annotations.find(mark=>mark.x>=crop.x&&mark.x<=crop.x+crop.width&&mark.y>=crop.y&&mark.y<=crop.y+crop.height);
        const x=mark?(mark.x-crop.x)/crop.width:.5,y=mark?(mark.y-crop.y)/crop.height:.5;
        const frame=requestAnimationFrame(()=>{
            const image=element.querySelector<HTMLElement>('.document-crop-viewport')??element.querySelector<HTMLElement>('.document-annotated-source');
            if(!image||!element.isConnected)return;
            const imageBounds=image.getBoundingClientRect(),viewportBounds=element.getBoundingClientRect();
            if(imageBounds.width<=0||imageBounds.height<=0)return;
            initialPan.current=true;
            // Annotation descriptions remain below the bitmap. Their height must
            // not change the source-relative point used to center the image.
            const left=imageBounds.left-viewportBounds.left-element.clientLeft+element.scrollLeft;
            const top=imageBounds.top-viewportBounds.top-element.clientTop+element.scrollTop;
            element.scrollLeft=Math.max(0,left+x*imageBounds.width-element.clientWidth/2);
            element.scrollTop=Math.max(0,top+y*imageBounds.height-element.clientHeight/2);
        });
        return()=>cancelAnimationFrame(frame);
    },[base,dimensions,step]);
    function changeScale(next:number) {
        const element=viewport.current;
        const center=element?{x:(element.scrollLeft+element.clientWidth/2)/Math.max(1,element.scrollWidth),y:(element.scrollTop+element.clientHeight/2)/Math.max(1,element.scrollHeight)}:null;
        setScale(next);
        requestAnimationFrame(()=>{if(element&&center){element.scrollLeft=center.x*element.scrollWidth-element.clientWidth/2;element.scrollTop=center.y*element.scrollHeight-element.clientHeight/2;}});
    }
    return <Dialog open onOpenChange={open=>{if(!open)onClose();}}><DialogContent {...appearanceScope} className="document-reader-zoom" lang="en" initialFocus={heading} finalFocus={finalFocus}>
        <DialogTitle ref={heading} tabIndex={-1}>Screenshot zoom · <span lang={contentLanguage}>{step.title}</span></DialogTitle>
        <DialogDescription>Pan the screenshot with a pointer or focus its viewport and use Arrow keys. Escape closes this view and returns to the same Step.</DialogDescription>
        <div className="document-reader-actions"><Button variant="neutral" disabled={scale<=50} onClick={()=>changeScale(Math.max(50,scale-25))}>Zoom out</Button><span role="status">{scale}%</span><Button variant="neutral" disabled={scale>=400} onClick={()=>changeScale(Math.min(400,scale+25))}>Zoom in</Button><Button variant="neutral" onClick={()=>{setScale(100);requestAnimationFrame(()=>viewport.current?.scrollTo({left:0,top:0}));}}>Reset zoom</Button><Button variant="neutral" onClick={onClose}>Close zoom</Button></div>
        <div ref={viewport} className="document-reader-zoom-viewport" role="region" aria-label="Zoomed screenshot viewport" tabIndex={0}
            onKeyDown={event=>{if(event.target!==event.currentTarget)return;const delta=event.shiftKey?10:40;const movement={ArrowLeft:[-delta,0],ArrowRight:[delta,0],ArrowUp:[0,-delta],ArrowDown:[0,delta]}[event.key];if(movement){event.preventDefault();event.currentTarget.scrollBy({left:movement[0],top:movement[1]});}}}
            onPointerDown={event=>{if(event.button!==0||(event.target as HTMLElement).closest('button,a'))return;event.preventDefault();event.currentTarget.focus();event.currentTarget.setPointerCapture(event.pointerId);drag.current={x:event.clientX,y:event.clientY,left:event.currentTarget.scrollLeft,top:event.currentTarget.scrollTop};}}
            onPointerMove={event=>{if(!drag.current||!event.currentTarget.hasPointerCapture(event.pointerId))return;event.currentTarget.scrollLeft=drag.current.left+drag.current.x-event.clientX;event.currentTarget.scrollTop=drag.current.top+drag.current.y-event.clientY;}}
            onPointerUp={event=>{drag.current=null;if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);}}
            onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
            <div style={{width:base?`${base*scale/100}px`:'100%'}}><DocumentAnnotatedImage src={src} annotations={step.annotations} crop={step.crop} altText={documentStepImageDescription(step)} decorative={step.decorative} contentLanguage={contentLanguage} onLoad={event=>setDimensions({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight})} onError={onError} /></div>
        </div><p lang={step.decorative?undefined:contentLanguage}>{step.decorative?'Decorative screenshot.':documentStepImageDescription(step)}</p>
    </DialogContent></Dialog>;
}
export function DocumentReaderGif({gif,contentLanguage,mediaUrl,onMediaFailure}:DocumentReaderMediaProps&{gif:DocumentGif}) {
    const [playing,setPlaying]=useState(false),[retry,setRetry]=useState(0),[loaded,setLoaded]=useState<string|null>(null),[failed,setFailed]=useState(false);
    const src=retryUrl(mediaUrl(gif.assetId,playing?'original':'thumbnail'),retry);
    return <figure className="document-reader-gif" lang="en">{failed?<div className="document-reader-media-error" role="status"><strong>GIF unavailable</strong><p lang={gif.decorative?undefined:contentLanguage}>{gif.decorative?'Decorative image.':gif.altText}</p><Button variant="neutral" onClick={()=>{setFailed(false);setLoaded(null);setRetry(value=>value+1);}}>Retry GIF</Button></div>:<><img key={src} src={src} alt={gif.decorative?'':gif.altText} lang={gif.decorative?undefined:contentLanguage} onLoad={()=>setLoaded(src)} onError={()=>{setPlaying(false);setFailed(true);void onMediaFailure(new Error('The protected GIF could not be loaded.')).catch(()=>{});}} />
        <div className="document-reader-actions"><Button variant="neutral" onClick={()=>{setPlaying(value=>!value);setRetry(value=>value+1);}}>{playing?'Pause GIF':'Play GIF'}</Button><span role="status">{loaded!==src?'Loading GIF…':playing?'Playing':'Paused'}</span></div></>}
        <figcaption><span lang={gif.decorative?undefined:contentLanguage}>{gif.decorative?'Decorative GIF':gif.altText}</span><p>Pause shows a still; playing again restarts.</p></figcaption></figure>;
}
