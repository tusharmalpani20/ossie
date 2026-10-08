import type { CaptureEditorHint, DocumentBlockPlacement } from '@ossie/shared';
import type { DocumentCaptureHandoffScope } from './document-capture-handoff';
import { readDocumentCaptureHint } from './document-capture-read';
import { ApiError } from './api';
export type DocumentCapturePreparationView = { pending: boolean; hint: CaptureEditorHint | null; error: string };
/** One explicit editor gap owns its read and inert hint until close or editor retirement. */
export class DocumentCapturePreparation {
 view: DocumentCapturePreparationView = { pending: false, hint: null, error: '' };
 private active = true;
 private sequence = 0;
 private abort: AbortController | null = null;
 private scope: DocumentCaptureHandoffScope;
 private placement: DocumentBlockPlacement;
 constructor(scope: DocumentCaptureHandoffScope, placement: DocumentBlockPlacement, private valid: () => boolean,
  private changed: () => void, private denied: () => void, private read: typeof readDocumentCaptureHint = readDocumentCaptureHint) {
  this.scope = { ...scope }; this.placement = { ...placement };
 }
 async check(): Promise<void> {
  if (!this.active || !this.valid() || this.view.pending) return;
  const sequence = ++this.sequence, abort = new AbortController(); this.abort?.abort(); this.abort = abort;
  const current = () => this.active && this.sequence === sequence;
  this.view = { pending: true, hint: null, error: '' }; this.changed();
  try {
   const hint = await this.read(this.scope, this.placement, abort.signal);
   if (!current()) return;
   if (!this.valid()) { this.retire(); return; }
   this.view = { pending: false, hint, error: '' };
  } catch (error) {
   if (!current()) return;
   if (!this.valid()) { this.retire(); return; }
   this.view = { pending: false, hint: null, error: error instanceof Error ? error.message : 'The saved position could not be checked.' };
   if (error instanceof ApiError && [401, 403, 404].includes(error.status)) this.denied();
  } finally { if (current()) this.changed(); }
 }
 retire(): void {
  if (!this.active) return;
  this.sequence++; this.abort?.abort(); this.abort = null;
  this.view = { pending: false, hint: null, error: 'The editor changed or is not saved. Finish your changes, then retry this original position.' }; this.changed();
 }
 dispose(): void { this.active = false; this.sequence++; this.abort?.abort(); this.changed = () => {}; this.denied = () => {}; }
}
