import { useEffect, useRef, useState } from 'react';
import type { ProjectSharedLinksQuery, ProjectSharedLinkItem } from '@ossie/shared';
import { ProjectSharedLinksController, type ProjectSharedLinksView as CollectionView } from './project-shared-links-controller';
import { ProjectSharedLinksView } from './ProjectSharedLinksView';
import { ProjectLinkCreatePicker } from './ProjectLinkCreatePicker';
import { DocumentShareDialog } from './DocumentShareDialog';
import { DemoShareDialog } from './DemoShareDialog';
import type { VerifiedLinkDuplicateTarget } from './link-duplicate-target';
import type { Project } from './projects-api';
import type { ShareLinkEntry } from './shared-links-navigation';

type Props = {
  project: Project; query: ProjectSharedLinksQuery;
  onQuery(query: ProjectSharedLinksQuery): void; onBack(): void;
  onContents(kind: 'document' | 'demo'): void; onAccessLost(): void;
  onAnalytics(contentId: string, kind: 'document' | 'demo', linkId?: string): void;
  initialShare?: ShareLinkEntry;
  onShareReturnClose?(unavailable: boolean): void;
  returnUnavailable?: boolean;
};
type ShareEntry = { contentId: string; kind: 'document' | 'demo'; linkId: string }
  | { contentId: string; kind: 'document' | 'demo'; target: VerifiedLinkDuplicateTarget };

export function ProjectSharedLinks(props: Props) {
  const latest = useRef(props); latest.current = props;
  const controller = useRef<ProjectSharedLinksController | null>(null);
  const [view, setView] = useState<CollectionView>({ query: props.query, data: null, loading: true, verified: false, denied: false, error: '' });
  const [online, setOnline] = useState(() => navigator.onLine);
  const network = useRef(online); network.current = online;
  const [entry, setEntry] = useState<ShareEntry | null>(props.initialShare ?? null), [shareOpen, setShareOpen] = useState(!!props.initialShare), [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false), busyRef = useRef(false);
  const pickerRef = useRef(pickerOpen); pickerRef.current = pickerOpen;
  const invoker = useRef<HTMLElement | null>(null);
  const queryKey = JSON.stringify(props.query);
  const currentView = JSON.stringify(view.query) === queryKey ? view
    : { query: props.query, data: null, loading: true, verified: false, denied: view.denied, error: '' };
  useEffect(() => {
    if (!props.initialShare) document.getElementById('project-shared-links-heading')?.focus();
    let alive = true;
    const current = new ProjectSharedLinksController(props.project.id,
      () => { if (alive) setView({ ...current.view }); },
      () => { if (alive) { setEntry(null); setShareOpen(false); setPickerOpen(false); latest.current.onAccessLost(); } });
    controller.current = current;
    const refresh = () => { if (!busyRef.current && !pickerRef.current && network.current) void current.load(latest.current.query); };
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => { alive = false; current.dispose(); window.removeEventListener('focus', refresh); window.clearInterval(timer); if (controller.current === current) controller.current = null; };
  }, [props.project.id]);
  useEffect(() => { void controller.current?.load(props.query); }, [props.project.id, queryKey]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  function refresh() { if (!busyRef.current) void controller.current?.load(latest.current.query); }
  function closeShare() { if (!busyRef.current) { setShareOpen(false); refresh(); if (props.initialShare) props.onShareReturnClose?.(false); } }
  function details(item: ProjectSharedLinkItem, target: HTMLElement) {
    if (busyRef.current || !currentView.verified || currentView.loading || currentView.data?.projectId !== props.project.id) return;
    invoker.current = target;
    setEntry({ contentId: item.link.contentId, kind: item.link.kind, linkId: item.link.id });
    setShareOpen(true);
  }
  function selected(target: VerifiedLinkDuplicateTarget) {
    if (busyRef.current || !currentView.data?.canManage || !online) return;
    setPickerOpen(false);
    setEntry({ contentId: target.descriptor.content.id, kind: target.kind, target });
    setShareOpen(true);
  }
  function returnFocus() {
    const target = invoker.current;
    // Closing Share refreshes authority immediately: the original Create
    // button can remain mounted but disabled, and a row may have disappeared.
    const destination = target?.isConnected && !target.matches(':disabled,[aria-disabled="true"]') && target.getClientRects().length
      ? target : document.getElementById('project-shared-links-heading');
    destination?.scrollIntoView({ block: 'nearest' });
    return destination;
  }
  const shared = entry && {
    projectId: props.project.id, contentId: entry.contentId, open: shareOpen,
    initialLinkId: 'linkId' in entry ? entry.linkId : undefined,
    onClose: closeShare, onAccessLost: () => { setShareOpen(false); setEntry(null); refresh(); if (props.initialShare) props.onShareReturnClose?.(true); },
    onBusyChange: (value: boolean) => { busyRef.current = value; setBusy(value); },
    finalFocus: returnFocus,
    onAnalytics: (linkId?: string) => props.onAnalytics(entry.contentId, entry.kind, linkId),
  };
  return <>
    {props.returnUnavailable && <p role="status" className="shared-links-notice">That Link or its content is unavailable. Browse the Shared Links you can access.</p>}
    <ProjectSharedLinksView projectId={props.project.id} projectName={props.project.name} view={currentView} online={online} busy={busy}
      onQuery={query => { if (!busyRef.current) props.onQuery(query); }} onRefresh={refresh}
      onBack={() => { if (!busyRef.current) props.onBack(); }} onContents={kind => { if (!busyRef.current) props.onContents(kind); }}
      onCreate={() => { if (!busyRef.current && currentView.data?.canManage && online) { invoker.current = document.activeElement as HTMLElement; setPickerOpen(true); } }}
      onDetails={details} onAnalytics={item => { if (!busyRef.current) props.onAnalytics(item.link.contentId, item.link.kind, item.link.id); }} />
    <ProjectLinkCreatePicker projectId={props.project.id} open={pickerOpen} online={online} canManage={!!currentView.data?.canManage}
      onClose={() => setPickerOpen(false)} onRefresh={refresh} onPublication={selected}
      finalFocus={returnFocus} />
    {entry && shared && (entry.kind === 'document'
      ? <DocumentShareDialog key={`document:${entry.contentId}:${'linkId' in entry ? entry.linkId : entry.target.publication.id}`} {...shared}
          publication={'target' in entry && entry.target.kind === 'document' ? entry.target.publication : undefined} />
      : <DemoShareDialog key={`demo:${entry.contentId}:${'linkId' in entry ? entry.linkId : entry.target.publication.id}`} {...shared}
          publication={'target' in entry && entry.target.kind === 'demo' ? entry.target.publication : undefined} />)}
  </>;
}
