import {useEffect,useRef,useState} from "react";
import {validateProjectOverview,type ProjectOverview as OverviewReceipt} from "@ossie/shared";
import {Button} from "@ossie/ui/components/button";
import {IconButton} from "@ossie/ui/components/icon-button";
import {RefreshAnalyticsIcon,ContentLibraryIcon} from "@ossie/ui/components/ossie-action-icons";
import {ScreenShare} from "lucide-react";
import {ProjectOverviewPublished} from "./ProjectOverviewPublished";
import {ProjectOverviewUsage} from "./ProjectOverviewUsage";
import {EmptyStateIllustration} from "@ossie/ui/components/empty-state-illustration";
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogFooter} from "@ossie/ui/components/dialog";
import {ApiError} from "./api";
import type {Project} from "./projects-api";
import {ContentCreate} from "./ContentCreate";
import {storedContentOperation} from "./content-types";
import {beforeNavigateEvent} from "./navigation";
import "./projects.css";
import "./project-overview.css";

type Resource="documents"|"demos"|"media"|"links"|"members"|"settings"|"analytics";
type View={key:string;status:"ready";data:OverviewReceipt}|{key:string;status:"loading"|"failed"|"denied"};

export function ProjectOverview({project,actorUserId,onBack,onAccessLost,onView,onOpenContent}:{
 project:Project;actorUserId:string;onBack:()=>void;onAccessLost:()=>void;onView:(view:Resource)=>void;onOpenContent:(content:{id:string;kind:"document"|"demo"},edit?:boolean)=>void;
}) {
 // Pending creation belongs to this actor/Project; a role refresh preserves its original attempt.
 const ownerKey=JSON.stringify([actorUserId,project.organizationId,project.id]);
 const authorityKey=JSON.stringify([ownerKey,project.role]);
 const documentKey=`ossie:content-create:${actorUserId}:${project.id}:document`;
 const demoKey=`ossie:content-create:${actorUserId}:${project.id}:demo`;
 const recoveringKind=storedContentOperation(documentKey)?'document':storedContentOperation(demoKey)?'demo':null;
 const recovering=!!recoveringKind;
 const [createKind,setCreateKind]=useState<'document'|'demo'>(recoveringKind??'document');
 const activeCreateKind=recoveringKind??createKind;
 const storageKey=activeCreateKind==='document'?documentKey:demoKey;
 const [revision,setRevision]=useState(0),[loaded,setLoaded]=useState<View|null>(null);
 const [createScope,setCreateScope]=useState<string|null>(()=>recovering?ownerKey:null),[captureScope,setCaptureScope]=useState<string|null>(null);
 const [busyState,setBusyState]=useState({key:ownerKey,value:recovering});
 // A persisted ID starts locked; the existing dialog releases it after a known outcome.
 const busy=busyState.key===ownerKey?busyState.value:recovering;
 const key=JSON.stringify([authorityKey,revision]);
 const currentKey=useRef(key),currentOwner=useRef(ownerKey),blocked=useRef(busy);
 currentKey.current=key;currentOwner.current=ownerKey;blocked.current=busy;
 const callbacks=useRef({onAccessLost,onOpenContent});callbacks.current={onAccessLost,onOpenContent};
 const heading=useRef<HTMLHeadingElement>(null),createButton=useRef<HTMLButtonElement>(null),demoButton=useRef<HTMLButtonElement>(null),captureButton=useRef<HTMLButtonElement>(null),focusAfter=useRef(false);
 const view:View=loaded?.key===key?loaded:{key,status:"loading"};
 const refresh=()=>setRevision(value=>value+1);
 useEffect(()=>{
  const guard=(event:Event)=>{if(blocked.current)event.preventDefault();};
  const unload=(event:BeforeUnloadEvent)=>{if(blocked.current){event.preventDefault();event.returnValue="";}};
  window.addEventListener(beforeNavigateEvent,guard);window.addEventListener("beforeunload",unload);
  return()=>{window.removeEventListener(beforeNavigateEvent,guard);window.removeEventListener("beforeunload",unload);};
 },[]);
 useEffect(()=>{
  const onFocus=()=>{if(!blocked.current&&!document.querySelector('[role="dialog"]'))refresh();};
  window.addEventListener("focus",onFocus);return()=>window.removeEventListener("focus",onFocus);
 },[authorityKey]);
 useEffect(()=>{
  let active=true;
  const controller=new AbortController();let rejectDeadline!:(error:Error)=>void;
  const interrupted=new Promise<never>((_,reject)=>{rejectDeadline=reject;});
  const timer=window.setTimeout(()=>{controller.abort();rejectDeadline(new Error("Overview timed out"));},20000);
  async function read(){
   try {
    const raw=await Promise.race([fetch(`/api/projects/${project.id}/overview`,{credentials:"same-origin",signal:controller.signal}).then(async response=>{
     if(!response.ok)throw new ApiError("Overview unavailable",response.status);
     return response.json() as Promise<unknown>;
    }),interrupted]);
    const data=validateProjectOverview(raw,project.id);if(!data)throw new Error("Invalid overview");
    if(active&&currentKey.current===key)setLoaded({key,status:"ready",data});
   }catch(error){
    if(!active||currentKey.current!==key)return;
    if(error instanceof ApiError&&[401,403,404].includes(error.status)){setLoaded({key,status:"denied"});callbacks.current.onAccessLost();}
    else setLoaded({key,status:"failed"});
   }finally{
    window.clearTimeout(timer);
    if(active&&currentKey.current===key&&focusAfter.current){focusAfter.current=false;requestAnimationFrame(()=>{if(active&&currentKey.current===key)heading.current?.focus();});}
   }
  }
  void read();return()=>{active=false;window.clearTimeout(timer);controller.abort();};
 },[key,project.id]);
 const finalFocus=()=>activeCreateKind==='demo'&&demoButton.current?.isConnected?demoButton.current:createButton.current?.isConnected?createButton.current:heading.current;
 const workflow=view.status==='ready'?view.data.workflow:undefined;
 const totals=[
  {label:'Documents',value:view.status==='ready'?view.data.totals.documents:null},
  {label:'Demos',value:view.status==='ready'?view.data.totals.demos:null},
  {label:'Published guides',value:workflow?.publishedGuides??null},
  {label:'Active sharing links',value:view.status==='ready'?view.data.totals.activeLinks:null},
 ];
 if(view.status==="denied")return <section className="project-overview-panel project-overview-state" role="alert"><EmptyStateIllustration kind="permission"/><h1 className="workspace-page-title" ref={heading} tabIndex={-1}>This Project is unavailable</h1><p className="workspace-page-subtitle">Choose a Project you can access. No Project name, counts or published guides are shown.</p><Button variant="neutral" onClick={onBack}>Back to Projects</Button></section>;
 return <section className="project-overview-panel" aria-busy={view.status==="loading"}>
  <div className="collection-heading"><div><h1 className="workspace-page-title" ref={heading} tabIndex={-1}>{project.name}</h1>{project.description && <p className="workspace-page-subtitle">{project.description}</p>}</div>
   <div className="project-overview-actions">
    <IconButton ref={captureButton} label="Capture with extension" disabled={busy} onClick={()=>setCaptureScope(ownerKey)}><ScreenShare/></IconButton>
    <IconButton ref={createButton} label="New Document" variant="neutral" disabled={busy} onClick={()=>{setCreateKind('document');setCreateScope(ownerKey);}}><ContentLibraryIcon kind="document"/></IconButton>
    <IconButton ref={demoButton} label="New Demo" variant="neutral" disabled={busy} onClick={()=>{setCreateKind('demo');setCreateScope(ownerKey);}}><ContentLibraryIcon kind="demo"/></IconButton>
    <IconButton label="Refresh overview" variant="neutral" disabled={busy||view.status==='loading'} onClick={()=>{focusAfter.current=true;refresh();}}><RefreshAnalyticsIcon/></IconButton>
   </div>
  </div>
  {view.status==="failed"?<div className="project-overview-state" role="alert"><EmptyStateIllustration kind="offline"/><h2>We couldn't get the latest overview</h2><p>Project totals and published guides are unavailable. This failed read did not change your work.</p><Button disabled={busy} onClick={()=>{focusAfter.current=true;refresh();}}>Retry loading</Button></div>:<>
   {view.status==="loading"&&<p role="status">Loading Project overview…</p>}
   <dl className="project-overview-totals">{totals.map(total=><div key={total.label}><dt>{total.label}</dt><dd>{total.value===null?'—':total.value.toLocaleString()}</dd></div>)}</dl>
   {view.status==='ready'?<>
    <ProjectOverviewUsage key={authorityKey} projectId={project.id} refreshKey={key} onOpen={()=>onView('analytics')} onAccessLost={onAccessLost}/>
    <ProjectOverviewPublished key={authorityKey} projectId={project.id} rows={workflow?.published} total={workflow?.publishedGuides??0} disabled={busy} onAccessLost={onAccessLost}/>
    {!!workflow?.expiringLinks.length&&<section className="project-overview-card"><h2>Links expiring soon</h2><p>These links expire within the next 7 days.</p><ul className="project-overview-expiring">{workflow.expiringLinks.map(link=><li key={link.id}><strong>{link.name}</strong><span>{link.contentTitle}</span><time dateTime={link.expiresAt}>{new Date(link.expiresAt).toLocaleString()}</time></li>)}</ul><Button variant="neutral" disabled={busy} onClick={()=>onView('links')}>{project.role==='member'?'View sharing links':'Manage sharing links'}</Button></section>}
   </>:<div className="project-overview-card" aria-hidden="true"><h2>Published guides</h2>{[0,1,2].map(i=><span key={i} className="project-overview-placeholder"/>)}</div>}

  </>}
  {(createScope===ownerKey||recovering)&&<ContentCreate key={`${ownerKey}:${activeCreateKind}`} projectId={project.id} kind={activeCreateKind} storageKey={storageKey} finalFocus={finalFocus}
   onClose={()=>{if(currentOwner.current===ownerKey)setCreateScope(null);}}
   onBusy={value=>{if(currentOwner.current!==ownerKey)return;blocked.current=value;setBusyState({key:ownerKey,value});}}
   onCreated={content=>{if(currentOwner.current!==ownerKey)return;blocked.current=false;setBusyState({key:ownerKey,value:false});setCreateScope(null);refresh();callbacks.current.onOpenContent(content,true);}}
   onAccessLost={()=>{if(currentOwner.current===ownerKey)callbacks.current.onAccessLost();}}/>}
  <Dialog open={captureScope===ownerKey} onOpenChange={open=>{if(!open)setCaptureScope(null);}}><DialogContent finalFocus={()=>captureButton.current?.isConnected?captureButton.current:heading.current}><DialogTitle>Capture a workflow with the extension</DialogTitle><DialogDescription>Recording starts in the Ossie extension. This dialog does not start capture or change its destination.</DialogDescription><ol className="project-overview-capture-steps"><li>Open the Ossie extension and connect to this instance: <strong>{location.origin}</strong>.</li><li>Sign in independently in the extension, then select the Organization that owns <strong>{project.name}</strong> and this Project.</li><li>Choose Document or Demo, review the destination, and select Start capture.</li><li>Accepted screenshots upload immediately to this Project's Media Library. Pause before sensitive pages; Finish opens review before creating the Draft.</li></ol><DialogFooter><Button onClick={()=>setCaptureScope(null)}>Done</Button></DialogFooter></DialogContent></Dialog>
 </section>;
}
