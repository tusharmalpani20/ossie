import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ContentLifecycleResult } from '@ossie/shared';
import { ContentLifecycleDialog } from './ContentLifecycleDialog';
import {
  ContentLifecycleController, initialContentLifecycleView,
  type ContentLifecycleScope, type ContentLifecycleView,
} from './content-lifecycle-controller';
import { beforeNavigateEvent } from './navigation';

type Props = {
  scope: ContentLifecycleScope;
  actorId: string;
  canManage: boolean;
  action: 'delete' | 'restore';
  onBusy(value: boolean): void;
  onClose(): void;
  onUnavailable(): void;
  onConfirmed(result: ContentLifecycleResult): void;
  checkAuthority(): Promise<boolean>;
  finalFocus?: () => HTMLElement | null;
};
const locked = (view: ContentLifecycleView) => ['pending', 'unknown', 'checking'].includes(view.phase);

/** Mount one management scope; ordinary editing access never grants lifecycle review. */
export function ContentLifecycle(props: Props) {
  const { scope, actorId, canManage, action } = props;
  const identity = `${actorId}:${scope.organizationId}:${scope.projectId}:${scope.contentId}:${scope.kind}`;
  const currentIdentity = useRef(identity); currentIdentity.current = identity;
  const latest = useRef(props); latest.current = props;
  const current = useRef<ContentLifecycleController | null>(null);
  const [snapshot, setSnapshot] = useState<{ identity: string; view: ContentLifecycleView } | null>(null);
  const [online, setOnline] = useState(navigator.onLine), [navigationNotice, setNavigationNotice] = useState('');
  const busy = useRef(false);
  useEffect(() => {
    let live = true;
    const controller = new ContentLifecycleController(scope, {
      actorId: () => latest.current.actorId,
      canRead: () => currentIdentity.current === identity && latest.current.canManage,
      canManage: () => currentIdentity.current === identity && latest.current.canManage,
      online: () => navigator.onLine,
    }, () => {
      if (!live || current.current !== controller || currentIdentity.current !== identity) return;
      const nextBusy = locked(controller.view);
      busy.current = nextBusy;
      latest.current.onBusy(nextBusy);
      if (!nextBusy) setNavigationNotice('');
      setSnapshot({ identity, view: structuredClone(controller.view) });
    }, () => { if (live && currentIdentity.current === identity) latest.current.onUnavailable(); });
    current.current = controller;
    setSnapshot({ identity, view: { ...initialContentLifecycleView(), phase: 'loading' } });
    void controller.load();
    return () => {
      live = false;
      if (current.current === controller) current.current = null;
      controller.dispose();
      busy.current = false;
      latest.current.onBusy(false);
    };
  }, [identity]);
  useLayoutEffect(() => { current.current?.contextChanged(); }, [actorId, canManage, online]);
  useEffect(() => {
    const connectivity = () => { setOnline(navigator.onLine); current.current?.contextChanged(); };
    const fresh = () => {
      if (document.visibilityState !== 'visible') return;
      // Project refresh may remove management without removing ordinary library access.
      void latest.current.checkAuthority().catch(() => {});
      current.current?.contextChanged();
    };
    const guard = (event: Event) => {
      if (!busy.current) { latest.current.onClose(); return; }
      event.preventDefault();
      setNavigationNotice('Keep this review open and check its exact result before leaving.');
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (!busy.current) return;
      event.preventDefault(); event.returnValue = '';
    };
    window.addEventListener('online', connectivity); window.addEventListener('offline', connectivity);
    window.addEventListener('focus', fresh); document.addEventListener('visibilitychange', fresh);
    window.addEventListener(beforeNavigateEvent, guard); window.addEventListener('beforeunload', unload);
    const timer = setInterval(fresh, 30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', connectivity); window.removeEventListener('offline', connectivity);
      window.removeEventListener('focus', fresh); document.removeEventListener('visibilitychange', fresh);
      window.removeEventListener(beforeNavigateEvent, guard); window.removeEventListener('beforeunload', unload);
    };
  }, []);
  // A changed scope/role is masked during render, before effect cleanup can run.
  const view: ContentLifecycleView = !canManage
    ? { ...initialContentLifecycleView(), phase: 'failed', accessDenied: true }
    : snapshot?.identity === identity ? snapshot.view
    : { ...initialContentLifecycleView(), phase: 'loading' };
  async function confirm() {
    const controller = current.current;
    if (!controller || busy.current) return;
    const outcome = await (action === 'delete' ? controller.delete() : controller.restore());
    if (current.current !== controller || currentIdentity.current !== identity || !outcome || !controller.view.review) return;
    latest.current.onConfirmed({ operation: outcome, review: structuredClone(controller.view.review) });
  }
  async function check() {
    const controller = current.current;
    if (!controller) return;
    const outcome = await controller.check();
    if (current.current !== controller || currentIdentity.current !== identity || !outcome || !controller.view.review) return;
    latest.current.onConfirmed({ operation: outcome, review: structuredClone(controller.view.review) });
  }
  return <ContentLifecycleDialog open kind={scope.kind} action={view.action ?? action} finalFocus={props.finalFocus}
    view={navigationNotice ? { ...view, error: [view.error, navigationNotice].filter(Boolean).join(' ') } : view}
    online={online} onTitle={value => current.current?.stageTitle(value)}
    onReview={() => { void current.current?.review(); }} onConfirm={() => { void confirm(); }}
    onCheck={() => { void check(); }} onClose={() => { if (!busy.current) latest.current.onClose(); }} />;
}
