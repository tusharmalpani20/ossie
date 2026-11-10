import {useEffect,useRef,useState} from 'react';
import {defaultDocumentLinkAnalyticsDateRange} from '@ossie/shared';
import {IconButton} from '@ossie/ui/components/icon-button';
import {AnalyticsActionIcon} from '@ossie/ui/components/ossie-action-icons';
import {ProjectAnalyticsController} from './project-analytics-controller';

/** Use the existing verified analytics protocol; a failed report never means zero. */
export function ProjectOverviewUsage({projectId,refreshKey,onOpen,onAccessLost}:{projectId:string;refreshKey:string;onOpen():void;onAccessLost():void}){
 const [,render]=useState(0);
 const controller=useRef<ProjectAnalyticsController|null>(null);
 const callbacks=useRef({onAccessLost});callbacks.current={onAccessLost};
 useEffect(()=>{
  const current=new ProjectAnalyticsController(projectId,()=>render(value=>value+1),()=>callbacks.current.onAccessLost());
  controller.current=current;
  void current.load({...defaultDocumentLinkAnalyticsDateRange(),status:'all',kind:'all',page:1});
  return()=>{if(controller.current===current)controller.current=null;current.dispose();};
 },[projectId,refreshKey]);
 const view=controller.current?.view;
 const data=view?.verified?view.data:null;
 return <section className="project-overview-card project-overview-usage" aria-busy={view?.loading??true}>
  <div className="project-overview-usage-context"><h2>Sharing and usage</h2><p>Public links and embeds · Last 28 days</p>{data?<p className="project-overview-detail">{data.from} – {data.to} · UTC</p>:view?.error?<p role="status">Usage is temporarily unavailable. Open Analytics to retry.</p>:<p role="status">Loading usage…</p>}</div>
  <dl className="project-overview-usage-totals"><div><dt>Views</dt><dd>{data?data.views.toLocaleString():'—'}</dd></div><div><dt>Completions</dt><dd>{data?data.completed.toLocaleString():'—'}</dd></div></dl>
  <IconButton label="Open Project analytics" variant="neutral" onClick={onOpen}><AnalyticsActionIcon/></IconButton>
 </section>;
}
