import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@ossie/ui/components/button';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { Brand } from './Entry';
import { DocumentReader } from './DocumentReader';
import { PublicDocumentReaderController, type PublicDocumentView } from './public-document-reader';
import './public-document-reader.css';
export function PublicDocumentReader({orgSlug,projectSlug,linkSlug}:{orgSlug:string;projectSlug:string;linkSlug:string}) {
    const path=useMemo(()=>`/api/public/documents/${[orgSlug,projectSlug,linkSlug].map(encodeURIComponent).join('/')}`,[orgSlug,projectSlug,linkSlug]);
    return <PublicDocumentReaderPath key={path} path={path} />;
}
function PublicDocumentReaderPath({path}:{path:string}) {
    const [view,setView]=useState<PublicDocumentView>({payload:null,loading:true,unavailable:false,error:''});
    const controller=useRef<PublicDocumentReaderController|null>(null),heading=useRef<HTMLHeadingElement>(null);
    useLayoutEffect(()=>{const root=document.documentElement,previous=root.getAttribute('data-ossie-theme');root.setAttribute('data-ossie-theme','ossie-pop');return()=>{if(previous===null)root.removeAttribute('data-ossie-theme');else root.setAttribute('data-ossie-theme',previous);};},[]);
    useLayoutEffect(()=>{document.documentElement.setAttribute('data-ossie-theme',view.payload?.publicationTheme??'ossie-pop');},[view.payload?.publicationTheme]);
    useEffect(()=>{
        const current=new PublicDocumentReaderController(path,()=>setView({...current.view}));controller.current=current;
        setView({payload:null,loading:true,unavailable:false,error:''});void current.refresh();
        const recheck=()=>{if(document.visibilityState==='visible')void current.refresh(true);};
        const timer=setInterval(()=>{if(document.visibilityState==='visible')void current.refresh();},15000);
        window.addEventListener('focus',recheck);window.addEventListener('online',recheck);document.addEventListener('visibilitychange',recheck);
        return()=>{current.dispose();clearInterval(timer);window.removeEventListener('focus',recheck);window.removeEventListener('online',recheck);document.removeEventListener('visibilitychange',recheck);if(controller.current===current)controller.current=null;};
    },[path]);
    useEffect(()=>{if(view.unavailable)requestAnimationFrame(()=>heading.current?.focus());},[view.unavailable]);
    const retry=()=>void controller.current?.refresh(true);
    return <main className="public-document-page"><header className="public-document-header"><Brand /><span>Shared document</span></header>
        {view.payload?<><div className="public-document-status" role="status">{view.error&&<><p>{view.error} The last confirmed copy remains below.</p><Button variant="neutral" onClick={retry}>Retry availability check</Button></>}</div>
            <DocumentReader draft={view.payload.draft} context="public-link" mediaUrl={(assetId,variant)=>`${path}/media/${encodeURIComponent(assetId)}/${variant}`}
                onMediaFailure={async()=>{await controller.current?.refresh(true);return !!controller.current?.view.payload;}} /></>
            :view.unavailable?<section className="public-document-unavailable"><EmptyStateIllustration kind="offline" /><div><h1 ref={heading} tabIndex={-1}>This shared page isn’t available</h1><p>The link may have expired or been turned off. Check with the person who shared it.</p><div className="public-document-actions"><Button variant="neutral" onClick={()=>history.back()}>Go back</Button><a href="/">Visit Ossie</a></div></div></section>
            :view.loading?<section className="public-document-loading" aria-busy="true"><p role="status">Loading shared document…</p><div className="content-skeleton"><div /><div /><div /></div></section>
            :<section className="public-document-unavailable"><EmptyStateIllustration kind="offline" /><div><h1 ref={heading} tabIndex={-1}>We couldn’t load this shared page</h1><p role="alert">{view.error}</p><Button onClick={retry}>Retry loading</Button></div></section>}
    </main>;
}
