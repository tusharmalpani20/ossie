import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import type { ContentLifecycleResult } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { ContentDraft } from './ContentDraft';
import { ContentLifecycle } from './ContentLifecycle';
import type { Project } from './projects-api';

type Props = Omit<ComponentProps<typeof ContentDraft>, 'projectId' | 'onDelete' | 'lifecycleOpen'> & {
  project: Project;
  onBusy(value: boolean): void;
};

/** The operation outlives the editor: deletion closes its collaboration connection immediately. */
export function ContentEditorLifecycle({ project, onBusy, ...draft }: Props) {
  const [open, setOpen] = useState(false), [retired, setRetired] = useState(false), [version, setVersion] = useState(0);
  const outcome = useRef<ContentLifecycleResult | null>(null), busy = useRef(false);
  const live = useRef(false);
  const invoker = useRef<HTMLButtonElement | null>(null), surface = useRef<HTMLDivElement>(null);
  const canManage = project.role === 'owner' || project.role === 'admin';
  const latest = useRef({ draft, onBusy }); latest.current = { draft, onBusy };
  useLayoutEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const finalFocus = () => invoker.current?.isConnected && !invoker.current.disabled
    ? invoker.current : surface.current?.querySelector<HTMLElement>('h1') ?? null;

  function close() {
    if (busy.current) return;
    const deleted = !!outcome.current?.review.content.deletedAt;
    outcome.current = null;
    setOpen(false);
    if (deleted) {
      // Let the editor's open-review guards retire before dispatching navigation.
      requestAnimationFrame(() => { if (live.current) latest.current.draft.onBack(); });
      return;
    }
    if (retired) { setRetired(false); setVersion(value => value + 1); }
    requestAnimationFrame(() => { if (live.current) finalFocus()?.focus({ preventScroll: true }); });
  }

  return <>
    <div className="content-editor-lifecycle" ref={surface} inert={open}>
      {retired ? <section className="collection-state">
        <h1 tabIndex={-1}>This saved Draft is unavailable</h1>
        <p>Review the current result before returning to the library.</p>
        <Button disabled={open} onClick={draft.onBack}>Back to library</Button>
      </section> : <ContentDraft key={`${draft.id}:${version}`} {...draft} projectId={project.id}
        lifecycleOpen={open} onDelete={canManage ? button => {
          if (open || busy.current) return;
          invoker.current = button; outcome.current = null; setOpen(true);
        } : undefined} />}
    </div>
    {open && <ContentLifecycle
      key={`${draft.actorUserId}:${project.organizationId}:${project.id}:${draft.id}:${draft.kind}`}
      scope={{ organizationId: project.organizationId, projectId: project.id, contentId: draft.id, kind: draft.kind }}
      actorId={draft.actorUserId} canManage={canManage} action="delete" finalFocus={finalFocus}
      checkAuthority={draft.checkAuthority} onClose={close}
      onBusy={value => { busy.current = value; latest.current.onBusy(value); }}
      onUnavailable={() => { setRetired(true); void latest.current.draft.checkAuthority().catch(() => {}); }}
      onConfirmed={result => {
        outcome.current = result;
        if (result.review.content.deletedAt) setRetired(true);
        else {
          // A historical Delete receipt cannot revive an old editor snapshot.
          setRetired(false); setVersion(value => value + 1);
        }
      }} />}
  </>;
}
