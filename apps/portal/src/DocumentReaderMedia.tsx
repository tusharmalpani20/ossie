import { useState } from 'react';
import { documentStepImageDescription, type DocumentGif, type DocumentStep } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { DocumentAnnotatedImage } from './DocumentAnnotatedImage';
import { DocumentBlurWarning } from './DocumentAnnotationLabels';
import { DocumentNoteList } from './DocumentImageCallouts';
export type DocumentReaderMediaProps = {
    contentLanguage?: string;
    mediaUrl: (assetId: string, variant: 'original' | 'thumbnail') => string;
    onMediaFailure: (reason: unknown) => Promise<boolean>;
};
function retryUrl(url: string, retry: number) { return `${url}${url.includes('?') ? '&' : '?'}readerRetry=${retry}`; }

/** Protected media transport belongs to the caller; local viewing never changes an asset. */
export function DocumentReaderScreenshot({step, contentLanguage, mediaUrl, onMediaFailure, onAnnotationSelect, editor, initialMarkId}: DocumentReaderMediaProps & {
    step:DocumentStep;
    editor?: boolean;
    initialMarkId?: string;
    onAnnotationSelect?: (id: string) => void;
}) {
    const [failed,setFailed]=useState(false),[ready,setReady]=useState(false),[retry,setRetry]=useState(0);
    if (!step.assetId) return null;
    const src=retryUrl(mediaUrl(step.assetId,'original'),retry);
    const failure=()=>{setFailed(true);setReady(false);void onMediaFailure(new Error('The protected screenshot could not be loaded.')).catch(()=>{});};
    return <div className="document-reader-screenshot" lang="en">
        {failed ? <div className="document-reader-media-error" role="status"><h4>Screenshot unavailable · <span lang={contentLanguage}>{step.title}</span></h4><p lang={step.decorative ? undefined : contentLanguage}>{step.decorative ? 'Decorative screenshot.' : documentStepImageDescription(step)}</p><p>The saved reference and instructions are retained.</p>
            {!!step.annotations.length && <div className="document-highlight-labels">
                {step.annotations.some(mark => mark.type === 'blur') && <DocumentBlurWarning />}
                <DocumentNoteList annotations={step.annotations} crop={step.crop ?? undefined} contentLanguage={contentLanguage} positions={[]} />
            </div>}
            <Button variant="neutral" onClick={()=>{setFailed(false);setReady(false);setRetry(value=>value+1);}}>Retry screenshot</Button></div>
            : <><DocumentAnnotatedImage readerPresentation editor={editor} initialMarkId={initialMarkId} src={src} annotations={step.annotations} crop={step.crop} altText={documentStepImageDescription(step)} decorative={step.decorative} contentLanguage={contentLanguage} onLoad={()=>setReady(true)} onError={failure} onAnnotationSelect={onAnnotationSelect} />
                {!ready && <p role="status">Loading screenshot…</p>}</>}
    </div>;
}
export function DocumentReaderGif({gif,contentLanguage,mediaUrl,onMediaFailure}:DocumentReaderMediaProps&{gif:DocumentGif}) {
    const [playing,setPlaying]=useState(false),[retry,setRetry]=useState(0),[loaded,setLoaded]=useState<string|null>(null),[failed,setFailed]=useState(false);
    const src=retryUrl(mediaUrl(gif.assetId,playing?'original':'thumbnail'),retry);
    return <figure className="document-reader-gif" lang="en">{failed?<div className="document-reader-media-error" role="status"><strong>GIF unavailable</strong><p lang={gif.decorative?undefined:contentLanguage}>{gif.decorative?'Decorative image.':gif.altText}</p><Button variant="neutral" onClick={()=>{setFailed(false);setLoaded(null);setRetry(value=>value+1);}}>Retry GIF</Button></div>:<><img key={src} src={src} alt={gif.decorative?'':gif.altText} lang={gif.decorative?undefined:contentLanguage} onLoad={()=>setLoaded(src)} onError={()=>{setPlaying(false);setFailed(true);void onMediaFailure(new Error('The protected GIF could not be loaded.')).catch(()=>{});}} />
        <div className="document-reader-actions"><Button variant="neutral" onClick={()=>{setPlaying(value=>!value);setRetry(value=>value+1);}}>{playing?'Pause GIF':'Play GIF'}</Button><span role="status">{loaded!==src?'Loading GIF…':playing?'Playing':'Paused'}</span></div></>}
        <figcaption><span lang={gif.decorative?undefined:contentLanguage}>{gif.decorative?'Decorative GIF':gif.altText}</span><p>Pause shows a still; playing again restarts.</p></figcaption></figure>;
}
