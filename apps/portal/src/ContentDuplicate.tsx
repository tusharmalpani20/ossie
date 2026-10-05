import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ContentDuplicateReceipt } from '@ossie/shared';
import { ContentDuplicateDialog } from './ContentDuplicateDialog';
import {
  ContentDuplicateController, initialContentDuplicateView,
  type ContentDuplicateScope, type ContentDuplicateView,
} from './content-duplication-controller';
import { beforeNavigateEvent } from './navigation';

export type ContentDuplicateProps = {
  scope: ContentDuplicateScope;
  projectName: string;
  canRead: boolean;
  onBusy(value: boolean): void;
  onClose(): void;
  onUnavailable(): void;
  onConfirmed(receipt: ContentDuplicateReceipt): void;
  onOpenCopy(receipt: ContentDuplicateReceipt): void;
  checkAuthority(): Promise<boolean>;
  finalFocus?: () => HTMLElement | null;
};
const locked = (view: ContentDuplicateView) => ['pending', 'unknown', 'checking'].includes(view.phase);
function journal(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try { return window.sessionStorage; }
  catch {
    // Storage failure must reach the controller's no-write recovery boundary.
    const unavailable = (): never => { throw Error('Browser recovery storage is unavailable.'); };
    return { getItem: unavailable, setItem: unavailable, removeItem: unavailable };
  }
}

/** Keep a frozen saved-source attempt alive independently of the editable Draft. */
export function ContentDuplicate(props: ContentDuplicateProps) {
  const { scope, canRead } = props;
  const identity = `${scope.actorId}:${scope.organizationId}:${scope.projectId}:${scope.contentId}:${scope.kind}`;
  const currentIdentity = useRef(identity); currentIdentity.current = identity;
  const latest = useRef(props); latest.current = props;
  const current = useRef<ContentDuplicateController | null>(null);
  const runtimeIdentity = useRef<string | null>(null);
  const authority = useRef(true), busy = useRef(false);
  const [snapshot, setSnapshot] = useState<{ identity: string; view: ContentDuplicateView } | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [navigationNotice, setNavigationNotice] = useState('');

  useEffect(() => {
    let live = true;
    authority.current = true;
    const controller = new ContentDuplicateController(scope, {
      actorId: () => latest.current.scope.actorId,
      canRead: () => currentIdentity.current === identity && latest.current.canRead && authority.current,
      online: () => navigator.onLine,
    }, publish, journal(), () => {
      if (live && current.current === controller && currentIdentity.current === identity) latest.current.onUnavailable();
    });
    function publish() {
      if (!live || current.current !== controller || currentIdentity.current !== identity) return;
      busy.current = locked(controller.view);
      latest.current.onBusy(busy.current);
      if (!live || current.current !== controller || currentIdentity.current !== identity) return;
      if (!busy.current) setNavigationNotice('');
      setSnapshot({ identity, view: structuredClone(controller.view) });
    }
    current.current = controller; runtimeIdentity.current = identity;
    publish(); // A journal-restored unknown attempt already owns navigation.
    controller.contextChanged();
    if (!controller.blocked) void controller.load();
    return () => {
      live = false;
      if (current.current === controller) { current.current = null; runtimeIdentity.current = null; }
      controller.dispose(); // The original actor's exact recovery journal survives unmount.
      busy.current = false;
      latest.current.onBusy(false);
    };
  }, [identity]);
  useLayoutEffect(() => { current.current?.contextChanged(); }, [identity, canRead, online]);

  useEffect(() => {
    let live = true, refreshing = false;
    const connectivity = () => { setOnline(navigator.onLine); current.current?.contextChanged(); };
    const fresh = async () => {
      if (!live || refreshing || document.visibilityState !== 'visible' || !navigator.onLine) return;
      const controller = current.current, identityAtStart = currentIdentity.current;
      if (!controller || runtimeIdentity.current !== identityAtStart || !latest.current.canRead) return;
      refreshing = true;
      try {
        const permitted = await latest.current.checkAuthority();
        if (!live || current.current !== controller || currentIdentity.current !== identityAtStart) return;
        if (!permitted) authority.current = false;
        controller.contextChanged();
        if (permitted && !controller.blocked && controller.view.phase !== 'confirmed') await controller.load();
      } catch {
        if (live && current.current === controller && currentIdentity.current === identityAtStart) {
          controller.invalidateReview('Project access could not be refreshed. Review again before creating a copy.');
        }
      }
      finally { refreshing = false; }
    };
    const guard = (event: Event) => {
      if (!latest.current.canRead || runtimeIdentity.current !== currentIdentity.current || !busy.current) { latest.current.onClose(); return; }
      event.preventDefault();
      setNavigationNotice('Check this exact copy operation before leaving.');
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (!latest.current.canRead || runtimeIdentity.current !== currentIdentity.current || !busy.current) return;
      event.preventDefault(); event.returnValue = '';
    };
    window.addEventListener('online', connectivity); window.addEventListener('offline', connectivity);
    window.addEventListener('focus', fresh); document.addEventListener('visibilitychange', fresh);
    window.addEventListener(beforeNavigateEvent, guard); window.addEventListener('beforeunload', unload);
    const timer = setInterval(() => { void fresh(); }, 30000);
    return () => {
      live = false; clearInterval(timer);
      window.removeEventListener('online', connectivity); window.removeEventListener('offline', connectivity);
      window.removeEventListener('focus', fresh); document.removeEventListener('visibilitychange', fresh);
      window.removeEventListener(beforeNavigateEvent, guard); window.removeEventListener('beforeunload', unload);
    };
  }, []);

  const view: ContentDuplicateView = !canRead
    ? { ...initialContentDuplicateView(), phase: 'failed', accessDenied: true }
    : snapshot?.identity === identity ? snapshot.view : initialContentDuplicateView();
  function activeController() {
    return latest.current.canRead && authority.current && currentIdentity.current === identity && runtimeIdentity.current === identity ? current.current : null;
  }
  async function resolve(checking: boolean) {
    const controller = activeController();
    if (!controller) return;
    const outcome = await (checking ? controller.check() : controller.confirm());
    if (activeController() !== controller || !outcome || controller.view.phase !== 'confirmed' || !controller.view.operation) return;
    latest.current.onConfirmed(outcome);
  }
  return <ContentDuplicateDialog view={navigationNotice ? { ...view, error: [view.error, navigationNotice].filter(Boolean).join(' ') } : view}
    kind={scope.kind} projectName={props.projectName} online={online} finalFocus={props.finalFocus}
    onTitle={value => activeController()?.stageTitle(value)}
    onReview={() => { void activeController()?.load(true); }} onConfirm={() => { void resolve(false); }}
    onCheck={() => { void resolve(true); }} onClose={() => { if (!busy.current || !latest.current.canRead) latest.current.onClose(); }}
    onOpenCopy={() => {
      const controller = activeController();
      if (controller?.view.phase === 'confirmed' && controller.view.operation) latest.current.onOpenCopy(structuredClone(controller.view.operation));
    }} />;
}
