import {useEffect,useRef,useState} from 'react';
import {validateDocumentPublicationOperation,validateDemoPublicationOperation,type DocumentPublicationDetail,type DemoPublicationDetail,type ProjectOverviewPublishedGuide} from '@ossie/shared';
import {IconButton} from '@ossie/ui/components/icon-button';
import {ContentLibraryIcon,PreviewActionIcon,ShareActionIcon} from '@ossie/ui/components/ossie-action-icons';
import {api,ApiError} from './api';
import {publicationDraftDigest} from './document-publication-source';
import {verifyPrivateDemoPublicationDetail} from './private-demo-publication';
import {PrivateDocumentReader} from './PrivateDocumentReader';
import {PrivateDemoReader} from './PrivateDemoReader';
import {DocumentShareDialog} from './DocumentShareDialog';
import {DemoShareDialog} from './DemoShareDialog';

type Selected={kind:'document';detail:DocumentPublicationDetail}|{kind:'demo';detail:DemoPublicationDetail};
/** Preview and Share resolve the listed immutable version, never the current Draft. */
export function ProjectOverviewPublished({projectId,rows,total,disabled,onAccessLost}:{projectId:string;rows:ProjectOverviewPublishedGuide[]|undefined;total:number;disabled:boolean;onAccessLost():void}){
 const [selected,setSelected]=useState<Selected|null>(null),[mode,setMode]=useState<'preview'|'share'>('preview');
 const [loading,setLoading]=useState(false),[error,setError]=useState('');
 const request=useRef<AbortController|null>(null),trigger=useRef<HTMLElement|null>(null),heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>()=>request.current?.abort(),[projectId]);
 const finalFocus=()=>trigger.current?.isConnected?trigger.current:heading.current;
 async function open(row:ProjectOverviewPublishedGuide,action:'preview'|'share'){
  request.current?.abort();const controller=new AbortController();request.current=controller;
  trigger.current=document.activeElement as HTMLElement;setLoading(true);setError('');setMode(action);
  try{
   const detail=await api<DocumentPublicationDetail|DemoPublicationDetail>(`/api/contents/${row.contentId}/publications/${row.publicationId}`,undefined,controller.signal);
   const copy=(row.kind==='document'?validateDocumentPublicationOperation:validateDemoPublicationOperation)({operationId:'00000000-0000-4000-8000-000000000000',publication:detail.publication}).publication;
   if(copy.id!==row.publicationId||copy.contentId!==row.contentId||copy.projectId!==projectId||copy.title!==row.title||copy.publishedAt!==row.publishedAt)throw Error('This published version could not be confirmed. Refresh the overview and try again.');
   let confirmed:Selected;
   if(row.kind==='demo')confirmed={kind:'demo',detail:await verifyPrivateDemoPublicationDetail(detail,controller.signal,copy as DemoPublicationDetail['publication'])};
   else{
    if(detail.draft.kind!=='document'||detail.draft.title!==copy.title||detail.draft.summary!==copy.summary||await publicationDraftDigest(JSON.stringify(detail.draft))!==copy.source.draftDigest)throw Error('This published version could not be confirmed.');
    confirmed={kind:'document',detail:detail as DocumentPublicationDetail};
   }
   if(!controller.signal.aborted)setSelected(confirmed);
  }catch(failure){if(controller.signal.aborted)return;if(failure instanceof ApiError&&[401,403,404].includes(failure.status))onAccessLost();else setError(failure instanceof Error?failure.message:'Unable to open this published guide.');}
  finally{if(!controller.signal.aborted)setLoading(false);}
 }
 const close=()=>setSelected(null);
 const common=selected?{projectId,contentId:selected.detail.publication.contentId,onClose:close,onAccessLost,finalFocus}:null;
 const checkAccess=async()=>{if(!selected)return false;await api(`/api/contents/${selected.detail.publication.contentId}/publications/${selected.detail.publication.id}`);return true;};
 return <section className="project-overview-card project-overview-published">
  <h2 ref={heading} tabIndex={-1}>Published guides</h2>
  <p>{total>6?'The 6 most recently published guides. Open Documents or Demos for the full collection.':'Preview the latest published version of each guide, or manage its sharing links.'}</p>
  {loading&&<p role="status">Opening published guide…</p>}{error&&<p role="alert" className="form-error">{error}</p>}
  {rows===undefined?<p role="status">Published guides are unavailable. Refresh the overview to retry.</p>:rows.length?<ul className="project-overview-published-list">{rows.map(row=><li key={row.contentId}>
   <ContentLibraryIcon kind={row.kind}/><div><strong>{row.title}</strong><span className="project-overview-detail">{row.kind==='document'?'Document':'Demo'} · Published <time dateTime={row.publishedAt}>{new Date(row.publishedAt).toLocaleString()}</time></span></div>
   <div className="project-overview-guide-actions"><IconButton label={`Preview published guide: ${row.title}`} variant="neutral" disabled={disabled||loading} onClick={()=>void open(row,'preview')}><PreviewActionIcon/></IconButton><IconButton label={`Share published guide: ${row.title}`} variant="neutral" disabled={disabled||loading} onClick={()=>void open(row,'share')}><ShareActionIcon/></IconButton></div>
  </li>)}</ul>:<div className="project-overview-empty"><h3>No published guides yet</h3><p>Publish a Document or Demo to preview and share it here.</p></div>}
  {selected&&common&&(mode==='share'?(selected.kind==='document'?<DocumentShareDialog {...common} open publication={selected.detail.publication}/>:<DemoShareDialog {...common} open publication={selected.detail.publication}/>):selected.kind==='document'?<PrivateDocumentReader {...common} draft={selected.detail.draft} publication={selected.detail.publication} context="publication" publicationAppearance error="" returnLabel="Back to overview" mediaUrl={(id,variant)=>`/api/projects/${projectId}/media/${id}/${variant}`} onMediaFailure={checkAccess}/>:<PrivateDemoReader {...common} draft={selected.detail.draft} publication={selected.detail.publication} context="publication" returnLabel="Back to overview" onFailure={checkAccess}/>)}
 </section>;
}
