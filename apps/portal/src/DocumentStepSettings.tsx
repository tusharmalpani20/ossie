import { useEffect, useRef, type ReactNode } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { CancelChangesActionIcon } from '@ossie/ui/components/ossie-action-icons';
import './document-step-settings.css';

/** Optional source/accessibility fields stay beside their Step, not in a sheet. */
export function DocumentStepSettings({ children, onClose }: { children: ReactNode; onClose(): void }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { panel.current?.querySelector<HTMLInputElement>('input')?.focus(); }, []);
  function close() {
    const title = panel.current?.closest('[data-document-block-id]')?.querySelector<HTMLInputElement>('input');
    onClose(); title?.focus();
  }
  return <div onKeyDown={event => {
    if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); close(); }
  }} ref={panel} className="document-step-settings" role="region" aria-label="Step link and image description">
    <div className="document-step-settings-heading"><h4>Step link and image description</h4>
      <IconButton variant="neutral" label="Close Step link and image description" onClick={close}><CancelChangesActionIcon /></IconButton>
    </div>{children}
  </div>;
}
