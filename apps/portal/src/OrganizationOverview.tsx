import {useEffect,useRef,useState} from "react";
import {validateOrganizationOverview,type OrganizationOverview as OverviewReceipt,type OrganizationOverviewRecent} from "@ossie/shared";
import {Button} from "@ossie/ui/components/button";
import {IconButton} from "@ossie/ui/components/icon-button";
import {CreateProjectIcon,RefreshAnalyticsIcon} from "@ossie/ui/components/ossie-action-icons";
import {EmptyStateIllustration} from "@ossie/ui/components/empty-state-illustration";
import {ApiError,type Organization} from "./api";
import {ProjectsLibrary,CreateProject} from "./Projects";
import type {Project} from "./projects-api";
import {navigate} from "./navigation";
import "./organization-overview.css";

type View={key:string;status:"ready";data:OverviewReceipt}|{key:string;status:"loading"|"failed"|"denied"};
const totals=[{key:"projects",label:"Projects"},{key:"documents",label:"Documents"},{key:"demos",label:"Demos"},{key:"members",label:"Members"}] as const;
export function OrganizationOverview({organization,actorUserId,onOpenProject,onAccessLost}:{
 organization:Organization;actorUserId:string;onOpenProject:(project:Project)=>void;onOpenContent:(content:OrganizationOverviewRecent)=>void;onAccessLost:()=>void;
}) {
 const [revision,setRevision]=useState(0),[loaded,setLoaded]=useState<View|null>(null),[createScope,setCreateScope]=useState<string|null>(null);
 // Creation recovery belongs to one actor/Organization; role refreshes preserve that attempt.
 const ownerKey=JSON.stringify([organization.id,actorUserId]);
 const authorityKey=JSON.stringify([organization.id,organization.role,actorUserId]);
 const key=JSON.stringify([authorityKey,revision]);
 const currentKey=useRef(key),currentOwner=useRef(ownerKey);
 currentKey.current=key;currentOwner.current=ownerKey;
 // Mask a previous scope or refresh synchronously, before effects can retire its request.
 const view:View=loaded?.key===key?loaded:{key,status:"loading"};
 const access=useRef(onAccessLost),heading=useRef<HTMLHeadingElement>(null),focusAfter=useRef(false);
 access.current=onAccessLost;
 const refresh=()=>setRevision(value=>value+1);
 useEffect(()=>{
  // A browser-focus refresh must not dispose New Project's pending/unknown operation dialog.
  const onFocus=()=>{if(!document.querySelector('[role="dialog"]'))refresh();};
  window.addEventListener("focus",onFocus);return()=>window.removeEventListener("focus",onFocus);
 },[authorityKey]);
 useEffect(()=>{
  let active=true;
  const controller=new AbortController();
  let rejectDeadline!:(error:Error)=>void;
  const interrupted=new Promise<never>((_,reject)=>{rejectDeadline=reject;});
  const timer=window.setTimeout(()=>{controller.abort();rejectDeadline(new Error("Overview timed out"));},20000);
  async function read(){
   try {
    const receipt=await Promise.race([fetch(`/api/organizations/${organization.id}/overview`,{credentials:"same-origin",signal:controller.signal}).then(async response=>{
     if(!response.ok)throw new ApiError("Overview unavailable",response.status);
     return response.json() as Promise<unknown>;
    }),interrupted]);
    const data=validateOrganizationOverview(receipt,organization.id);
    if(!data)throw new Error("Invalid overview");
    if(active&&currentKey.current===key)setLoaded({key,status:"ready",data});
   } catch(error){
    if(!active||currentKey.current!==key)return;
    if(error instanceof ApiError&&[401,403,404].includes(error.status)){
     setLoaded({key,status:"denied"});access.current();
    }else setLoaded({key,status:"failed"});
   } finally {
    window.clearTimeout(timer);
    if(active&&currentKey.current===key&&focusAfter.current){focusAfter.current=false;requestAnimationFrame(()=>{if(active&&currentKey.current===key)heading.current?.focus();});}
   }
  }
  void read();
  return()=>{active=false;window.clearTimeout(timer);controller.abort();};
 },[key,organization.id]);
 if(view.status==="denied")return <section className="organization-overview organization-overview-state" role="alert">
  <EmptyStateIllustration kind="permission"/><h1 className="workspace-page-title" ref={heading} tabIndex={-1}>This Organization is unavailable</h1>
  <p>Choose an Organization you can access. No Project names or counts are shown.</p>
 </section>;
 return <section className="organization-overview" aria-busy={view.status==="loading"}>
  <div className="collection-heading"><div><h1 className="workspace-page-title" ref={heading} tabIndex={-1}>Organization overview</h1></div>
   <div className="organization-overview-actions"><IconButton label="New Project" onClick={()=>setCreateScope(ownerKey)}><CreateProjectIcon /></IconButton><IconButton label="Refresh overview" variant="neutral" disabled={view.status==="loading"} onClick={()=>{focusAfter.current=true;refresh();}}><RefreshAnalyticsIcon /></IconButton></div>
  </div>
  {view.status==="failed"?<div className="organization-overview-state" role="alert">
   <EmptyStateIllustration kind="offline"/><h2>We couldn't get the latest overview</h2>
   <p>Projects and totals are unavailable. This failed read did not change your work.</p>
   <div className="organization-overview-actions"><Button onClick={()=>{focusAfter.current=true;refresh();}}>Retry loading</Button><Button variant="neutral" onClick={()=>navigate("/?tab=projects")}>Open Projects</Button></div>
  </div>:<>
   {view.status==="loading"&&<p role="status">Loading Organization overview…</p>}
   <dl className="organization-overview-totals">{totals.map(({key:field,label})=><div key={field} className="organization-overview-total"><dt>{label}</dt><dd>{view.status==="ready"?view.data.totals[field]:<span className="organization-overview-placeholder" aria-hidden="true"/>}</dd></div>)}</dl>
   {view.status==="ready"?<div className="organization-overview-columns">
    <ProjectsLibrary key={authorityKey} organization={organization} embedded refreshRevision={revision} onOpen={onOpenProject} onAccessLost={onAccessLost}/>
   </div>:<div className="organization-overview-columns" aria-hidden="true"><div className="organization-overview-loading"><h2>Projects</h2>{[0,1,2].map(i=><span key={i} className="organization-overview-placeholder"/>)}</div></div>}
  </>}
  <CreateProject key={ownerKey} open={createScope===ownerKey} organization={organization}
   onClose={()=>{if(currentOwner.current===ownerKey)setCreateScope(null);}}
   onCreated={project=>{if(currentOwner.current!==ownerKey)return;setCreateScope(null);refresh();onOpenProject(project);}}
   onAccessLost={()=>{if(currentOwner.current===ownerKey)access.current();}}/>
 </section>;
}
