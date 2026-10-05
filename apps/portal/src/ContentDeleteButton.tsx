import { Button } from '@ossie/ui/components/button';

type Props = {
  kind: 'document' | 'demo';
  disabled: boolean;
  boundary(): void;
  ready(): boolean;
  onDelete(invoker: HTMLButtonElement): void;
};

/** Flush native edits before admitting a separate whole-Content review. */
export function ContentDeleteButton({ kind, disabled, boundary, ready, onDelete }: Props) {
  return <Button variant="danger" disabled={disabled} onClick={event => {
    boundary();
    if (!disabled && ready()) onDelete(event.currentTarget);
  }}>Delete {kind === 'document' ? 'Document' : 'Demo'}</Button>;
}
