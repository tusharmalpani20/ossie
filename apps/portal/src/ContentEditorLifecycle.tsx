import { canManageProjectContent } from "@ossie/shared";
import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import type { ContentLifecycleResult, ContentDuplicateReceipt } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { ContentDraft } from './ContentDraft';
import { ContentLifecycle } from './ContentLifecycle';
import { ContentDuplicate } from './ContentDuplicate';
import type { Project } from './projects-api';

type Props = Omit<ComponentProps<typeof ContentDraft>, 'projectId' | 'onDelete' | 'onDuplicate' | 'lifecycleOpen'> & {
  project: Project;
  onBusy(value: boolean): void;
  onOpenCopy(receipt: ContentDuplicateReceipt): void;
};

/** The operation outlives the editor: deletion closes its collaboration connection immediately. */
export function ContentEditorLifecycle({ project, onBusy, onOpenCopy, ...draft }: Props) {
  const [open, setOpen] = useState(false), [retired, setRetired] = useState(false), [version, setVersion] = useState(0);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const outcome = useRef<ContentLifecycleResult | null>(null), busy = useRef(false);
  const live = useRef(false);
  const invoker = useRef<HTMLButtonElement | null>(null), surface = useRef<HTMLDivElement>(null);
  const canManage = canManageProjectContent(project.role);
  const latest = useRef({ draft, onBusy, onOpenCopy }); latest.current = { draft, onBusy, onOpenCopy };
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
    <div className="content-editor-lifecycle" ref={surface} inert={open || duplicateOpen}>
      {retired ? <section className="collection-state">
        <h1 tabIndex={-1}>This saved Draft is unavailable</h1>
        <p>Review the current result before returning to the library.</p>
        <Button disabled={open} onClick={draft.onBack}>Back to library</Button>
      </section> : <ContentDraft key={`${draft.id}:${version}`} {...draft} projectId={project.id}
        lifecycleOpen={open || duplicateOpen} onDuplicate={button => {
          if (open || duplicateOpen || busy.current) return;
          invoker.current = button; setDuplicateOpen(true);
        }} onDelete={canManage ? button => {
          if (open || duplicateOpen || busy.current) return;
          invoker.current = button; outcome.current = null; setOpen(true);
        } : undefined} />}
    </div>
    {duplicateOpen && <ContentDuplicate
      scope={{ actorId: draft.actorUserId, organizationId: project.organizationId, projectId: project.id, contentId: draft.id, kind: draft.kind }}
      projectName={project.name} canRead={!retired} checkAuthority={draft.checkAuthority} finalFocus={finalFocus}
      onBusy={value => { busy.current = value; latest.current.onBusy(value); }}
      onUnavailable={() => { void latest.current.draft.checkAuthority().catch(() => {}); }}
      onConfirmed={() => {}}
      onClose={() => {
        if (busy.current) return;
        setDuplicateOpen(false);
        // Wait for the editor's review guards to re-enable its persistent invoker.
        requestAnimationFrame(() => { if (live.current) finalFocus()?.focus({ preventScroll: true }); });
      }}
      onOpenCopy={receipt => {
        if (busy.current) return;
        // Source editing stayed paused and entered with no local proposals.
        // Navigate while its review guards still hold, including a later stale generation.
        if (live.current) latest.current.onOpenCopy(receipt);
        setDuplicateOpen(false);
      }} />}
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
