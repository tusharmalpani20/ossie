import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@ossie/ui/components/button';
import { Field } from '@ossie/ui/components/field';
import { Textarea } from '@ossie/ui/components/textarea';
import { PublicDocumentShareController, type PublicDocumentShareView } from './public-document-share';

export function PublicDocumentShare({ path, address, available, onUnavailable }: {
  path: string; address: string; available: boolean; onUnavailable: () => void;
}) {
  const [view, setView] = useState<PublicDocumentShareView>({ pending: false, url: '', message: '' });
  const controller = useRef<PublicDocumentShareController | null>(null);
  const denied = useRef(onUnavailable); denied.current = onUnavailable;
  useLayoutEffect(() => {
    setView({ pending: false, url: '', message: '' });
    if (!available) return;
    const current = new PublicDocumentShareController(path, address, () => setView({ ...current.view }), () => denied.current());
    controller.current = current;
    return () => { current.dispose(); if (controller.current === current) controller.current = null; };
  }, [path, address, available]);
  return <div className="public-document-share">
    <Button disabled={!available || view.pending} onClick={() => void controller.current?.copy()}>{view.pending ? 'Copying…' : 'Copy link'}</Button>
    {available && view.message && <p role="status">{view.message}</p>}
    {available && view.url && <Field id="public-document-copy-url" label="Public Link URL">
      <Textarea id="public-document-copy-url" readOnly value={view.url} rows={2} onFocus={event => event.currentTarget.select()} />
    </Field>}
  </div>;
}
