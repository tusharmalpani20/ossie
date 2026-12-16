import { useEffect, useRef, useState } from 'react';
import type { ProjectLinkTarget, ProjectLinkTargetsQuery } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { BackActionIcon } from '@ossie/ui/components/ossie-action-icons';
import './project-link-target-picker.css';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { ProjectLinkTargetPicker } from './ProjectLinkTargetPicker';
import { ProjectLinkTargetsController, type LinkTargetsView } from './link-targets-controller';
import { readLinkDuplicateTarget, type VerifiedLinkDuplicateTarget } from './link-duplicate-target';
import { ApiError } from './api';

type Props = {
  projectId: string; open: boolean; online: boolean; canManage: boolean;
  onClose(): void; onRefresh(): void;
  onPublication(target: VerifiedLinkDuplicateTarget): void;
  finalFocus(): HTMLElement | null;
};
const initial: LinkTargetsView = { query: { kind: 'all', q: '', page: 1 }, data: null,
  loading: false, verified: false, denied: false, error: '' };

/** This chooser reads an exact immutable copy; the subsequent Share form freshly authorizes Create. */
export function ProjectLinkCreatePicker(props: Props) {
  const latest = useRef(props); latest.current = props;
  const runtime = useRef<ProjectLinkTargetsController | null>(null);
  const [view, setView] = useState<LinkTargetsView>(initial);
  const [selected, setSelected] = useState<ProjectLinkTarget | null>(null);
  const [reading, setReading] = useState(false), [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null), sequence = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const closeRead = () => { sequence.current++; abort.current?.abort(); abort.current = null; setReading(false); };
  useEffect(() => {
    let alive = true;
    const controller = new ProjectLinkTargetsController(props.projectId,
      () => { if (alive) setView({ ...controller.view }); },
      () => { if (alive) { closeRead(); setSelected(null); setError(''); latest.current.onRefresh(); } });
    runtime.current = controller;
    setView(initial); setSelected(null); setError('');
    return () => { alive = false; sequence.current++; abort.current?.abort(); controller.dispose(); if (runtime.current === controller) runtime.current = null; };
  }, [props.projectId]);
  useEffect(() => {
    if (props.open) void runtime.current?.load();
    else { closeRead(); setSelected(null); setError(''); }
  }, [props.open, props.projectId]);
  useEffect(() => { if (!props.canManage || !props.online) closeRead(); }, [props.canManage, props.online]);
  async function review(target: ProjectLinkTarget) {
    if (!latest.current.open || !latest.current.canManage || !latest.current.online || reading || view.denied) return;
    closeRead();
    const current = new AbortController(), attempt = ++sequence.current;
    abort.current = current; setSelected(structuredClone(target)); setReading(true); setError('');
    try {
      const verified = await readLinkDuplicateTarget(target, current.signal);
      if (attempt !== sequence.current || current.signal.aborted || !latest.current.open || !latest.current.canManage || !latest.current.online) return;
      latest.current.onPublication(verified);
    } catch (failure) {
      if (attempt !== sequence.current || current.signal.aborted || !latest.current.open) return;
      if (failure instanceof ApiError && [401,403,404].includes(failure.status)) {
        setSelected(null); setError('The selected published content is unavailable. Refresh the collection to review current access.');
        void runtime.current?.load(view.query);
        latest.current.onRefresh();
      } else setError('The selected published copy could not be confirmed. Retry this selected copy.');
    } finally {
      if (attempt === sequence.current) { abort.current = null; setReading(false); }
    }
  }
  const locked = reading || !props.online || !props.canManage;
  return <Dialog open={props.open} onOpenChange={open => { if (!open) { closeRead(); props.onClose(); } }}>
    <DialogContent className="document-share-dialog project-link-create-dialog" initialFocus={heading} finalFocus={props.finalFocus}>
      <header className="project-link-create-header">
        <DialogTitle ref={heading} tabIndex={-1}>Create a Shared Link</DialogTitle>
        <DialogDescription>Choose a published Document or Demo.</DialogDescription>
      </header>
      <div className="document-share-body">
        {!props.online && <p role="status" className="content-note">Reconnect, then retry choosing a published copy.</p>}
        {!props.canManage && <p role="alert" className="content-note">Creating Links requires Project Owner, Project Admin or Organization Admin access.</p>}
        <ProjectLinkTargetPicker projectId={props.projectId} view={view} selected={selected} disabled={locked}
          onQuery={(query: ProjectLinkTargetsQuery) => { if (!locked) void runtime.current?.load(query); }}
          onSelect={target => void review(target)} />
        {reading && <p role="status" aria-busy="true">Verifying this immutable Publication…</p>}
        {error && <div className="form-error" role="alert"><p>{error}</p>
          {selected && <Button variant="neutral" disabled={locked} onClick={() => void review(selected)}>Retry this published copy</Button>}
          {!selected && <Button variant="neutral" disabled={locked} onClick={() => { void runtime.current?.load(view.query); props.onRefresh(); }}>Refresh published targets</Button>}
        </div>}
      </div>
      <footer className="document-share-footer"><IconButton label="Cancel Shared Link creation" variant="neutral" onClick={() => { closeRead(); props.onClose(); }}><BackActionIcon /></IconButton></footer>
    </DialogContent>
  </Dialog>;
}
