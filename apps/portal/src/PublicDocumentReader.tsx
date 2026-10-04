import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { documentPreviewPath } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { Brand } from './Entry';
import { DocumentReader } from './DocumentReader';
import { PublicDocumentReaderController, type PublicDocumentView } from './public-document-reader';
import './public-document-reader.css';

type PreviewScope = { contentId: string; linkId: string };
export function PublicDocumentReader({orgSlug,projectSlug,linkSlug}:{orgSlug:string;projectSlug:string;linkSlug:string}) {
    const address=useMemo(()=>`/${[orgSlug,projectSlug,'share',linkSlug].map(encodeURIComponent).join('/')}`,[orgSlug,projectSlug,linkSlug]);
    const path=useMemo(()=>`/api/public/documents/${[orgSlug,projectSlug,linkSlug].map(encodeURIComponent).join('/')}`,[orgSlug,projectSlug,linkSlug]);
    return <DocumentLinkViewer key={path} path={path} address={address} />;
}
/** This isolated surface fetches only the authorized preview, never mounts the portal. */
export function PrivateDocumentEmbedPreview(scope:PreviewScope) {
    const path=`/api/contents/${scope.contentId}/links/${scope.linkId}/preview`;
    return <DocumentLinkViewer key={path} path={path} address={documentPreviewPath(scope)} preview={scope} />;
}
function DocumentLinkViewer({path,address,preview}:{path:string;address:string;preview?:PreviewScope}) {
    const [view,setView]=useState<PublicDocumentView>({payload:null,loading:true,unavailable:false,error:''});
    const controller=useRef<PublicDocumentReaderController|null>(null),heading=useRef<HTMLHeadingElement>(null);
    const query=new URLSearchParams(window.location.search);
    const compact=!!preview||window.parent!==window||query.get('embed')==='1';
    const chrome=query.get('chrome')==='light'?'light':query.get('chrome')==='dark'?'dark':'current';
    useLayoutEffect(()=>{
        const root=document.documentElement,previous=root.getAttribute('data-ossie-theme');
        root.setAttribute('data-ossie-theme','ossie-pop');
        return()=>{if(previous===null)root.removeAttribute('data-ossie-theme');else root.setAttribute('data-ossie-theme',previous);};
    },[]);
    useLayoutEffect(()=>{document.documentElement.setAttribute('data-ossie-theme',view.payload?.publicationTheme??'ossie-pop');},[view.payload?.publicationTheme]);
    useEffect(()=>{
        const current=new PublicDocumentReaderController(path,()=>setView({...current.view}),undefined,{privatePreview:!!preview});
        controller.current=current;setView({payload:null,loading:true,unavailable:false,error:''});void current.refresh();
        const recheck=()=>{if(document.visibilityState==='visible')void current.refresh(true);};
        const timer=setInterval(()=>{if(document.visibilityState==='visible')void current.refresh();},15000);
        window.addEventListener('focus',recheck);window.addEventListener('online',recheck);document.addEventListener('visibilitychange',recheck);
        return()=>{current.dispose();clearInterval(timer);window.removeEventListener('focus',recheck);window.removeEventListener('online',recheck);document.removeEventListener('visibilitychange',recheck);if(controller.current===current)controller.current=null;};
    },[path,!!preview]);
    // Preview status carries no content or authority detail, and never targets another origin.
    useEffect(()=>{
        if(!preview||window.parent===window)return;
        window.parent.postMessage({type:'ossie-document-preview',contentId:preview.contentId,linkId:preview.linkId,
            state:view.unavailable?'unavailable':view.error?'error':view.payload?'ready':'loading'},window.location.origin);
    },[preview?.contentId,preview?.linkId,view.unavailable,view.error,!!view.payload]);
    useEffect(()=>{if(view.unavailable)requestAnimationFrame(()=>heading.current?.focus());},[view.unavailable]);
    const retry=()=>void controller.current?.refresh(true);
    return <main aria-label={preview?'Private Document Embed preview':'Public shared Document'} className={`public-document-page${compact?' document-embed-viewer':''}`}>
        <header className="public-document-header viewer-chrome" data-embed-chrome={chrome}>
            <Brand />{compact&&view.payload?<h1>{view.payload.draft.title}</h1>:<span>Shared document</span>}
            {compact&&view.payload&&<a href={address} target="_blank" rel="noopener noreferrer">{preview?'Open preview':'Open full guide'} ↗</a>}
        </header>
        {view.payload?<>
            <div className="public-document-status" role="status">{view.error&&<><p>{view.error} The last confirmed copy remains below.</p><Button variant="neutral" onClick={retry}>Retry availability check</Button></>}</div>
            <DocumentReader draft={view.payload.draft} context="public-link" chrome={chrome} mediaUrl={(assetId,variant)=>`${path}/media/${encodeURIComponent(assetId)}/${variant}`}
                onMediaFailure={async()=>{await controller.current?.refresh(true);return !!controller.current?.view.payload;}} />
        </>:view.unavailable?<>
            <section className="public-document-unavailable"><EmptyStateIllustration kind="offline" /><div>
                <h1 ref={heading} tabIndex={-1}>This shared page isn’t available</h1>
                <p>The link may have expired or been turned off. Check with the person who shared it.</p>
                {!compact&&<div className="public-document-actions"><Button variant="neutral" onClick={()=>history.back()}>Go back</Button><a href="/">Visit Ossie</a></div>}
            </div></section>
            {compact&&<footer className="document-embed-unavailable-footer viewer-chrome" data-embed-chrome={chrome}><p>No private content is shown for an unavailable link.</p><span>Powered by Ossie</span></footer>}
        </>:view.loading?<section className="public-document-loading" aria-busy="true"><p role="status">Loading shared document…</p><div className="content-skeleton"><div /><div /><div /></div></section>
        :<section className="public-document-unavailable"><EmptyStateIllustration kind="offline" /><div><h1 ref={heading} tabIndex={-1}>We couldn’t load this shared page</h1><p role="alert">{view.error}</p><Button onClick={retry}>Retry loading</Button></div></section>}
    </main>;
}
