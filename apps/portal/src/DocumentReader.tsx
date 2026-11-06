import { DocumentDraftPreview } from './DocumentDraftPreview';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { validateDraftSourceUrl, type DocumentDraft, type DocumentPublication } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { DraftCoverImage } from './DraftCoverImage';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';
import { DocumentCallout } from './DocumentCallout';
import { DocumentDivider } from './DocumentDivider';
import { DocumentReaderGif, DocumentReaderScreenshot, type DocumentReaderMediaProps } from './DocumentReaderMedia';
import { documentReaderItems, documentReaderNeighbor, documentReaderStepProgress, type DocumentReaderItem } from './document-reader-navigation';
import { DocumentStepQualification, documentStepHalfVisible } from './document-step-qualification';
import './document-reader.css';
import { usePublicationAppearanceScope } from './PublicationAppearanceScope';

export type DocumentReaderProps = DocumentReaderMediaProps & {
    draft: DocumentDraft;
    context: 'draft-preview' | 'publication' | 'public-link';
    publication?: Pick<DocumentPublication, 'publishedAt' | 'publishedBy'>;
    onBack?: () => void;
    returnLabel?: string;
    onReview?: () => void;
    chrome?: 'current' | 'light' | 'dark';
    onStepReached?: (stepId: string) => void;
    presentationAvailable?: boolean;
};
function readerDocumentVisible() {
    return document.visibilityState==='visible'&&(document as Document & {prerendering?:boolean}).prerendering!==true;
}
function safeSourceLink(value: string) {
    // Source URLs retain their literal spelling under the source contract;
    // rich-body links have a different whitespace grammar.
    try { return validateDraftSourceUrl(value) !== null; } catch { return false; }
}
/** One visible snapshot serves private preview and authorized immutable reading, without an editor runtime. */
export function DocumentReader(props: DocumentReaderProps) {
    return props.context === 'draft-preview' ? <DocumentDraftPreview {...props} /> : <SnapshotDocumentReader {...props} />;
}

function SnapshotDocumentReader({draft,context,publication,mediaUrl,onMediaFailure,onBack,onReview,chrome='current',onStepReached,presentationAvailable=true}:DocumentReaderProps) {
    const appearanceScope=usePublicationAppearanceScope();
    const items=useMemo(()=>documentReaderItems(draft),[draft]),prefix=useId();
    const [selected,setSelected]=useState<string|null>(()=>items[0]?.id??null),[mode,setMode]=useState<'scroll'|'slides'>('scroll'),[contentsOpen,setContentsOpen]=useState(false),[completed,setCompleted]=useState(false),[zoomedItem,setZoomedItem]=useState<string|null>(null);
    const zoomChanged=useCallback((id:string,open:boolean)=>setZoomedItem(previous=>open?id:previous===id?null:previous),[]);
    const root=useRef<HTMLElement>(null),scroll=useRef<HTMLDivElement>(null),headings=useRef(new Map<string,HTMLElement>()),articles=useRef(new Map<string,HTMLElement>()),drawerHeading=useRef<HTMLHeadingElement>(null),contentsTrigger=useRef<HTMLElement|null>(null),pendingFocus=useRef<string|null>(null);
    const navigation=useRef<{id:string;scrollTop:number}|null>(null);
    useEffect(()=>{navigation.current=null;},[items]);
    const qualification=useRef(new DocumentStepQualification()),reachedCallback=useRef(onStepReached);
    reachedCallback.current=onStepReached;
    const resetExposure=useRef<()=>void>(()=>{});
    const [readerVisibility,setReaderVisibility]=useState(()=>({visible:typeof document==='undefined'||readerDocumentVisible()}));
    const readerVisible=readerVisibility.visible&&presentationAvailable;
    useEffect(()=>{
        const visibilityChanged=()=>{
            if(!readerDocumentVisible())resetExposure.current();
            // A hide/show pair must reset timing even if React batches both events.
            setReaderVisibility({visible:readerDocumentVisible()});
        };
        document.addEventListener('visibilitychange',visibilityChanged);
        document.addEventListener('prerenderingchange',visibilityChanged);
        return()=>{
            document.removeEventListener('visibilitychange',visibilityChanged);
            document.removeEventListener('prerenderingchange',visibilityChanged);
        };
    },[]);
    const active=items.find(item=>item.id===selected)??items[0],progress=documentReaderStepProgress(items,active?.id??null);
    const before=documentReaderNeighbor(items,active?.id??null,-1),after=documentReaderNeighbor(items,active?.id??null,1);
    function focus(id:string) {
        requestAnimationFrame(()=>{
            const element=headings.current.get(id);
            element?.scrollIntoView({block:'start',behavior:'instant'});element?.focus({preventScroll:true});
            if(navigation.current&&scroll.current)navigation.current.scrollTop=scroll.current.scrollTop;
        });
    }
    function choose(id:string) {
        const item=items.find(item=>item.id===id)??items.find(item=>item.sectionId===id);
        if(item){
            navigation.current={id:item.id,scrollTop:scroll.current?.scrollTop??0};
            setSelected(item.id);
        }
        else if(draft.sections.some(section=>section.id===id))setMode('scroll');
        setCompleted(false);
        pendingFocus.current=mode==='slides'&&item?item.id:id;
        if(contentsOpen)setContentsOpen(false);else focus(pendingFocus.current);
    }
    function openContents() { contentsTrigger.current=document.activeElement as HTMLElement|null;pendingFocus.current=null;setContentsOpen(true); }
    function switchMode(next:'scroll'|'slides') {
        if(next===mode)return;
        navigation.current=next==='scroll'&&active?{id:active.id,scrollTop:0}:null;
        setMode(next);setCompleted(false);
        if(active)focus(active.id);
    }
    useEffect(()=>{
        if(mode!=='slides'||!readerVisible||!readerDocumentVisible()||contentsOpen||zoomedItem!==null||completed||active?.block.type!=='step')return;
        if(qualification.current.slide(active.id))reachedCallback.current?.(active.id);
    },[mode,readerVisibility,presentationAvailable,contentsOpen,zoomedItem,completed,active?.id,active?.block.type]);
    useEffect(()=>{
        if(mode!=='scroll'||!readerVisible||contentsOpen||zoomedItem!==null||!scroll.current)return;
        const viewport=scroll.current,timers=new Map<string,ReturnType<typeof setTimeout>>();
        const exposures=new Map<string,DocumentStepQualification>();
        const reset=()=>{
            for(const timer of timers.values())clearTimeout(timer);
            timers.clear();exposures.clear();
        };
        resetExposure.current=reset;
        function qualify(item:DocumentReaderItem,enough:boolean) {
            if(!enough||!readerDocumentVisible()) {
                exposures.delete(item.id);
                return;
            }
            let exposure=exposures.get(item.id);
            if(!exposure){exposure=new DocumentStepQualification();exposures.set(item.id,exposure);}
            if(exposure.sample(item.id,true,performance.now())) {
                if(qualification.current.slide(item.id))reachedCallback.current?.(item.id);
                if(item.stepNumber===progress.total)setCompleted(true);
            }
        }
        const schedule=(item:DocumentReaderItem)=>{
            const delay=exposures.get(item.id)?.delay(item.id,performance.now())??null;
            if(delay===null||timers.has(item.id))return;
            timers.set(item.id,setTimeout(()=>{
                timers.delete(item.id);
                const element=articles.current.get(item.id),bounds=viewport.getBoundingClientRect();
                // Recheck current full bounds at the deadline. Timer delivery may be
                // early, so pending exposure is rescheduled for the remaining duration.
                const clip={
                    left:Math.max(0,bounds.left+viewport.clientLeft),
                    top:Math.max(0,bounds.top+viewport.clientTop),
                    right:Math.min(window.innerWidth,bounds.left+viewport.clientLeft+viewport.clientWidth),
                    bottom:Math.min(window.innerHeight,bounds.top+viewport.clientTop+viewport.clientHeight),
                };
                qualify(item,!!element&&documentStepHalfVisible(element.getBoundingClientRect(),clip));
                schedule(item);
            },delay));
        };
        function updateSelected() {
            // Native navigation may stop at the scroll limit with an earlier,
            // taller article nearer the top. Keep the chosen item until the
            // viewport actually moves, including scrollbar and AT scrolling.
            if(navigation.current&&items.some(item=>item.id===navigation.current?.id))return;
            const bounds=viewport.getBoundingClientRect();
            const candidates=items.filter(item=>{
                const rect=articles.current.get(item.id)?.getBoundingClientRect();
                return rect&&rect.bottom>bounds.top&&rect.top<bounds.bottom;
            }).sort((a,b)=>Math.abs((articles.current.get(a.id)?.getBoundingClientRect().top??Infinity)-bounds.top)-Math.abs((articles.current.get(b.id)?.getBoundingClientRect().top??Infinity)-bounds.top));
            if(candidates[0])setSelected(candidates[0].id);
        }
        function scrolled() {
            if(navigation.current&&viewport.scrollTop!==navigation.current.scrollTop)navigation.current=null;
            updateSelected();
        }
        viewport.addEventListener('scroll',scrolled);
        const observer=new IntersectionObserver(entries=>{
            for(const entry of entries) {
                const id=(entry.target as HTMLElement).dataset.readerItem;
                if(!id)continue;
                const item=items.find(item=>item.id===id);
                const enough=entry.isIntersecting&&documentStepHalfVisible(entry.boundingClientRect,entry.intersectionRect);
                if(item?.block.type==='step') {
                    qualify(item,enough);
                    if(enough)schedule(item);
                    if(!enough&&timers.has(id)){clearTimeout(timers.get(id)!);timers.delete(id);}
                }
            }
            updateSelected();
        },{root:viewport,threshold:Array.from({length:21},(_,i)=>i/20)});
        for(const item of items){const element=articles.current.get(item.id);if(element)observer.observe(element);}
        return()=>{
            observer.disconnect();
            viewport.removeEventListener('scroll',scrolled);
            reset();
            if(resetExposure.current===reset)resetExposure.current=()=>{};
        };
    },[items,mode,progress.total,contentsOpen,zoomedItem,readerVisibility,presentationAvailable]);
    const headingRef=(id:string)=>(element:HTMLElement|null)=>{if(element)headings.current.set(id,element);else headings.current.delete(id);};
    // Keep generated English labels separate from authored words in mixed names.
    function itemName(item:DocumentReaderItem) {
        const block=item.block;
        if(block.type==='step')return <>Step {item.stepNumber}: <span lang={draft.locale}>{block.title}</span></>;
        if(block.type==='header')return <span lang={draft.locale}>{block.title}</span>;
        return block.type==='gif'?'GIF':block.type==='divider'?'Divider':block.type==='tip'?'Tip':block.type==='alert'?'Alert':'Text';
    }
    function itemContent(item:DocumentReaderItem) {
        const block=item.block,name=itemName(item);
        return <article key={item.id} id={`${prefix}-block-${item.id}`} data-reader-item={item.id} ref={element=>{if(element)articles.current.set(item.id,element);else articles.current.delete(item.id);}} className="document-reader-block">
            {block.type!=='tip'&&block.type!=='alert'&&<h3 ref={headingRef(item.id)} tabIndex={-1} className="document-reader-block-heading">{name}</h3>}
            {block.type==='step'&&<><DocumentBodyRenderer body={block.body} lang={draft.locale} />{block.assetId?<DocumentReaderScreenshot key={`${block.id}:${block.assetId}`} step={block} contentLanguage={draft.locale} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} onZoomOpenChange={zoomChanged} presentationAvailable={presentationAvailable} />:context!=='public-link'&&<p className="document-reader-note">This Step has no screenshot.</p>}
                {block.sourceUrl&&safeSourceLink(block.sourceUrl)&&<p className="document-reader-source"><a href={block.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">Open captured source: {block.sourceUrl} <span>(opens in a new tab)</span></a></p>}</>}
                        {block.type==='divider'&&<DocumentDivider />}
            {block.type==='gif'&&<DocumentReaderGif key={`${block.id}:${block.assetId}`} gif={block} contentLanguage={draft.locale} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />}
            {(block.type==='text'||block.type==='tip'||block.type==='alert')&&<DocumentCallout type={block.type==='text'?undefined:block.type} labelHeadingRef={block.type==='text'?undefined:headingRef(item.id)}><DocumentBodyRenderer body={block.body} lang={draft.locale} /></DocumentCallout>}
        </article>;
    }
    const outline=<nav aria-label="Document Contents" className="document-reader-contents-list">{draft.sections.map(section=><div key={section.id}>
        <Button variant="neutral" className="document-reader-section-link" onClick={()=>choose(section.id)}><span lang={draft.locale}>{section.title}</span></Button>
        {items.filter(item=>item.sectionId===section.id).map(item=><Button key={item.id} variant="neutral" aria-current={active?.id===item.id?'step':undefined} onClick={()=>choose(item.id)}><span>{itemName(item)}</span>{active?.id===item.id&&<span className="sr-only"> · Current item</span>}</Button>)}
    </div>)}</nav>;
    function readAgain(){setCompleted(false);if(items[0])choose(items[0].id);}
    return <section ref={root} lang="en" className="document-reader" aria-label={context==='draft-preview'?'Private Document Draft preview':context==='public-link'?'Shared Document':'Private Document Publication'}>
        <div className="document-reader-header"><div><div className="document-reader-title">{draft.icon&&<span className="document-reader-icon" aria-hidden="true">{draft.icon}</span>}<h2 tabIndex={-1} lang={draft.locale}>{draft.title}</h2></div>{draft.summary&&<p className="document-reader-summary" lang={draft.locale}>{draft.summary}</p>}
            {context!=='public-link'&&<p className="document-reader-note">{context==='draft-preview'?'Private Draft preview · Existing Links keep their published copy.':'Private immutable Publication · A public Link is created separately.'}</p>}
            {context==='publication'&&publication&&<p className="document-reader-summary">Published {new Date(publication.publishedAt).toLocaleString()} by {publication.publishedBy.name}.</p>}</div>
            <div className="document-reader-actions">{context!=='public-link'&&onBack&&<Button variant="neutral" onClick={onBack}>{context==='draft-preview'?'Back to editor':'Back'}</Button>}{context!=='public-link'&&onReview&&<Button onClick={onReview}>Review &amp; publish</Button>}</div>
        </div>
        <DraftCoverImage cover={draft.cover} contentLanguage={draft.locale} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />
        <div className="document-reader-toolbar viewer-chrome" data-embed-chrome={chrome}><div role="group" aria-label="Reading mode"><Button variant="neutral" aria-pressed={mode==='scroll'} onClick={()=>switchMode('scroll')}>Scroll</Button><Button variant="neutral" aria-pressed={mode==='slides'} onClick={()=>switchMode('slides')}>Slides</Button></div>
            <Button className="document-reader-contents-open" variant="neutral" onClick={openContents}>Contents · {draft.sections.length} Section{draft.sections.length===1?'':'s'}</Button>
            <p role="status">{mode==='slides'?`Item ${active?items.indexOf(active)+1:0} of ${items.length} · `:''}{progress.total?`Step ${progress.current} of ${progress.total}`:`${items.length} content ${items.length===1?'item':'items'}`}</p>
            {progress.total>0&&<progress max={progress.total} value={progress.current} aria-label="Current Step progress" />}
        </div>
        {!items.length?<div className="document-reader-empty"><EmptyStateIllustration kind="documents" /><h3>No visible content</h3><p>This snapshot has no blocks to read.</p></div>:<div className="document-reader-layout">
            <aside className="document-reader-contents"><h3>Contents</h3>{outline}</aside>
            <div className="document-reader-main">{mode==='scroll'?<div ref={scroll} className="document-reader-scroll" tabIndex={0} role="region" aria-label="Document reading area" onFocusCapture={event=>{
                    // Contents drawer restores heading focus itself rather than
                    // using focus(); record that native jump before scroll fires.
                    if(navigation.current&&event.target===headings.current.get(navigation.current.id))navigation.current.scrollTop=event.currentTarget.scrollTop;
                }}>{draft.sections.map(section=><section key={section.id} className="document-reader-section"><h2 ref={headingRef(section.id)} id={`${prefix}-section-${section.id}`} tabIndex={-1} lang={draft.locale}>{section.title}</h2>{items.filter(item=>item.sectionId===section.id).map(itemContent)}</section>)}</div>
                :<div className="document-reader-slide" tabIndex={0} role="region" aria-label="Document slide" onKeyDown={event=>{
                    const target=event.target as HTMLElement, popup=target.closest('[data-slot="dialog-content"]');
                    // The reader may itself be hosted in a full-screen dialog;
                    // only a nested zoom/Contents dialog owns these Arrow keys.
                    if(contentsOpen||target.closest('button,a,input,textarea,select')||(popup&&!popup.contains(event.currentTarget)))return;
                    const next=event.key==='ArrowLeft'?before:event.key==='ArrowRight'?after:null;if(next){event.preventDefault();choose(next.id);}
                }}>{completed?<div className="document-reader-completed"><EmptyStateIllustration kind="documents" /><h3 tabIndex={-1}>Reading complete</h3><p>You reached the end of this snapshot.</p><Button onClick={readAgain}>Read again</Button><Button variant="neutral" onClick={openContents}>Open Contents</Button></div>:active&&<><h2 lang={draft.locale}>{active.sectionTitle}</h2>{itemContent(active)}</>}</div>}
                {mode==='scroll'&&completed&&<p role="status" className="document-reader-note">The final Step has been reached. You can continue reading or return to Contents.</p>}
                <div className="document-reader-navigation viewer-chrome" data-embed-chrome={chrome}><Button variant="neutral" disabled={!before||completed&&mode==='slides'} onClick={()=>before&&choose(before.id)}><span>Previous{before&&<>: {itemName(before)}</>}</span></Button>
                    {after?<Button variant="neutral" disabled={completed&&mode==='slides'} onClick={()=>choose(after.id)}><span>Next: {itemName(after)}</span></Button>:<Button disabled={completed&&mode==='slides'} onClick={()=>{setCompleted(true);if(mode==='slides')requestAnimationFrame(()=>root.current?.querySelector<HTMLElement>('.document-reader-completed h3')?.focus());}}>Finish reading</Button>}</div>
            </div>
        </div>}
        <Dialog open={contentsOpen&&presentationAvailable} onOpenChange={setContentsOpen}><DialogContent {...appearanceScope} lang="en" className="document-reader-contents-dialog" initialFocus={drawerHeading} finalFocus={()=>pendingFocus.current?headings.current.get(pendingFocus.current)??contentsTrigger.current:contentsTrigger.current}>
            <DialogTitle ref={drawerHeading} tabIndex={-1}>Document Contents</DialogTitle><DialogDescription>Choose a Section or item to read.</DialogDescription>{outline}<Button variant="neutral" onClick={()=>setContentsOpen(false)}>Close Contents</Button>
        </DialogContent></Dialog>
    </section>;
}
