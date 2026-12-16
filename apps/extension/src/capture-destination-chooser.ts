import { isProjectRole } from "@ossie/shared";
import type { CaptureDestination, CaptureDestinationCollection, CaptureDestinationContent, CaptureParentPage, CaptureEntryPage, CaptureParentChoice, CaptureGapReview, CaptureDestinationReview, CaptureGapNeighbor, CaptureParent, DraftKind } from '@ossie/shared';
import { connectionStatus, type ConnectionState } from './extension-types';
import { request } from './runtime-client';
import { normalizeInstanceOrigin } from './instance-origin';
import { validateCaptureDestinationCollection, validateCaptureParentPage, validateCaptureEntryPage, validateCaptureDestinationReview, type CaptureTarget } from '@ossie/shared';
export type CaptureChooserRead = (action: string, args: Record<string, unknown>) => Promise<unknown>;
export type CaptureChooserDeadline = (expire: () => void) => () => void;
export type CaptureChooserQuery = { q: string; page: number; pageSize: 25 | 50 | 100 };
export type CaptureChooserView = {
 kind: DraftKind; query: CaptureChooserQuery; available: boolean; denied: boolean; stale: boolean;
 loading: 'contents' | 'parents' | 'entries' | 'review' | null; error: string;
 contents: CaptureDestinationCollection | null; content: CaptureDestinationContent | null;
 parents: CaptureParentPage | null; parent: CaptureParentChoice | null; entries: CaptureEntryPage | null;
 gaps: CaptureGapReview[]; gap: CaptureGapReview | null; review: CaptureDestinationReview | null;
 destination: Extract<CaptureDestination, { type: 'existing' }> | null;
};
const deadline: CaptureChooserDeadline = expire => {
 const timer = setTimeout(expire, 20_000); return () => clearTimeout(timer);
};
const canonicalId = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const validPage = (page: number) => Number.isSafeInteger(page) && page >= 1 && page <= 1_000_000;
function context(connection: ConnectionState, kind: DraftKind) {
 const { instance, user, organization, project, sessionExpiresAt } = connection;
 const key = JSON.stringify([kind, instance?.origin, instance?.id, instance?.protocolMajor, instance?.capture,
  user?.id, organization?.id, organization?.role, project?.id, project?.organizationId, project?.role,
  sessionExpiresAt, connection.pendingSignIn, connection.exchangeUnknown, connection.signoutUnknown]);
 let available = !!instance && instance.protocolMajor === 1 && instance.capture && !!user && !!organization && !!project
  && [instance.id, user.id, organization.id, project.id].every(canonicalId) && project.organizationId === organization.id
  && ['admin','member'].includes(organization.role) && isProjectRole(project.role)
  && !!sessionExpiresAt && Date.parse(sessionExpiresAt) > Date.now()
  && !connection.pendingSignIn && !connection.exchangeUnknown && !connection.signoutUnknown;
 try { available &&= !!instance && normalizeInstanceOrigin(instance.origin).origin === instance.origin; }
 catch { available = false; }
 return { key, projectId: available ? project!.id : null, expires: Date.parse(sessionExpiresAt ?? '') };
}
function empty(kind: DraftKind, available: boolean): CaptureChooserView {
 return { kind, available, query: { q: '', page: 1, pageSize: 25 }, denied: false, stale: false,
  loading: null, error: '', contents: null, content: null, parents: null, parent: null,
  entries: null, gaps: [], gap: null, review: null, destination: null };
}
function target(content: CaptureDestinationContent): CaptureTarget {
 return { contentId: content.id, kind: content.kind, expectedGeneration: content.generation, expectedRevision: content.revision };
}
function destination(content: CaptureDestinationContent, gap: CaptureGapReview): Extract<CaptureDestination, { type: 'existing' }> {
 const common = { type: 'existing' as const, contentId: content.id, expectedGeneration: content.generation, expectedRevision: content.revision };
 return content.kind === 'document' ? { ...common, kind: 'document', placement: {
  sectionId: gap.parent.id, previousBlockId: gap.previous?.id ?? null, nextBlockId: gap.next?.id ?? null } }
  : { ...common, kind: 'demo', placement: {
   chapterId: gap.parent.id, previousScreenId: gap.previous?.id ?? null, nextScreenId: gap.next?.id ?? null } };
}
function gaps(data: CaptureEntryPage): CaptureGapReview[] {
 const result: CaptureGapReview[] = data.items.map((next,i) => ({ kind: data.content.kind, parent: data.parent,
  position: next.position, previous: i ? data.items[i-1]! : data.previous, next }));
 // A page's final row is not necessarily the parent's final entry.
 if (data.page * data.pageSize >= data.total) result.push({ kind: data.content.kind, parent: data.parent,
  position: data.total+1, previous: data.items.at(-1) ?? null, next: null });
 return result;
}
function sameParent(a: CaptureParent, b: CaptureParent) {
 return a.id === b.id && a.title === b.title && a.position === b.position;
}
function sameNeighbor(a: CaptureGapNeighbor | null, b: CaptureGapNeighbor | null) {
 return !a || !b ? a === b : a.id === b.id && a.type === b.type && a.title === b.title
  && a.position === b.position && a.ordinal === b.ordinal;
}
function sameGap(a: CaptureGapReview, b: CaptureGapReview) {
 return a.kind === b.kind && a.position === b.position && sameParent(a.parent,b.parent)
  && sameNeighbor(a.previous,b.previous) && sameNeighbor(a.next,b.next);
}
async function interrupted<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
 let reject!: () => void;
 const cancelled = new Promise<never>((_resolve,fail) => { reject = () => fail(new Error('Retired capture destination read')); });
 signal.addEventListener('abort', reject, { once: true });
 // Attach the pending promise even when transport itself retired the read synchronously.
 if (signal.aborted) reject();
 try { return await Promise.race([pending, cancelled]); }
 finally { signal.removeEventListener('abort', reject); }
}
/** In-memory preparation only. Checked geometry is neither durable freezing nor Start/Finish authority. */
export class CaptureDestinationChooser {
 private state: CaptureChooserView;
 private scope: ReturnType<typeof context>;
 private active = true;
 private sequence = 0;
 private abort: AbortController | null = null;
 constructor(connection: ConnectionState, kind: DraftKind, private changed: () => void,
  private accessLost: () => void = () => {}, private read: CaptureChooserRead = request,
  private startDeadline: CaptureChooserDeadline = deadline) {
  this.scope = context(connection,kind); this.state = empty(kind,!!this.scope.projectId);
 }
 // Never expose the mutable checked rows or a pending request's binding to consumers.
 get view(): CaptureChooserView {
  // Expiry can occur without another connection snapshot or render context change.
  return this.active && this.scope.expires > Date.now()
   ? structuredClone(this.state) : { ...empty(this.state.kind,false), denied: this.state.denied };
 }
 private retire() { this.sequence++; this.abort?.abort(); this.abort = null; }
 private usable() { return this.active && this.scope.expires > Date.now() && this.state.available && !this.state.denied && !!this.scope.projectId; }
 private clearSelection() {
  this.state = { ...this.state, content: null, parents: null, parent: null, entries: null,
   gaps: [], gap: null, review: null, destination: null };
 }
 private clearParent() {
  this.state = { ...this.state, parent: null, entries: null, gaps: [], gap: null, review: null, destination: null };
 }
 private clearGap() { this.state = { ...this.state, gap: null, review: null, destination: null }; }
 setContext(connection: ConnectionState, kind: DraftKind): void {
  if (!this.active) return;
  const scope = context(connection,kind);
  if (scope.key === this.scope.key && scope.projectId === this.scope.projectId) return;
  this.retire(); this.scope = scope; this.state = empty(kind,!!scope.projectId); this.changed();
 }
 clear(): void {
  if (!this.active) return;
  this.retire(); this.state = { ...empty(this.state.kind,this.state.available), denied: this.state.denied }; this.changed();
 }
 private async run(stage: NonNullable<CaptureChooserView['loading']>, action: string, args: Record<string, unknown>,
  accept: (raw: unknown) => void): Promise<void> {
  this.retire(); const sequence = this.sequence, abort = new AbortController(); this.abort = abort;
  const current = () => this.active && sequence === this.sequence;
  this.state = { ...this.state, loading: stage, error: '', stale: false };
  const retireDeadline = this.startDeadline(() => { if (current()) abort.abort(); });
  try {
   this.changed(); if (!current()) return;
   if (abort.signal.aborted || !this.usable()) throw new Error('Interrupted capture destination read');
   const raw = await interrupted(this.read(action,structuredClone(args)),abort.signal);
   if (!current()) return;
   if (abort.signal.aborted || !this.usable()) throw new Error('Interrupted capture destination read');
   accept(raw);
  } catch (error) {
   if (!current()) return;
   if (!(this.scope.expires > Date.now())) { this.state = empty(this.state.kind,false); return; }
   const status = connectionStatus(error);
   if ([401,403,404].includes(status ?? 0)) {
    this.state = { ...empty(this.state.kind,false), denied: true }; this.changed();
    if (current() && this.scope.expires > Date.now()) this.accessLost();
    return;
   }
   if (status === 409) {
    this.state = { ...empty(this.state.kind,this.state.available), query: this.state.query, stale: true,
     error: 'The destination changed. Load current choices and review the exact position again.' };
   } else this.state = { ...this.state, review: null, destination: null,
    error: 'Destination details could not be loaded or confirmed. Try again.' };
  } finally {
   retireDeadline();
   if (current()) {
    this.abort = null;
    this.state = this.scope.expires > Date.now() ? { ...this.state, loading: null } : empty(this.state.kind,false);
    this.changed();
   }
  }
 }
 async loadContents(query: CaptureChooserQuery = this.state.query): Promise<void> {
  if (!this.usable() || typeof query.q !== 'string' || query.q.length > 2000 || query.q.includes('\0')
   || !validPage(query.page) || ![25,50,100].includes(query.pageSize)) return;
  const selected = { q: query.q.trim(), page: query.page, pageSize: query.pageSize }, kind = this.state.kind;
  const projectId = this.scope.projectId!;
  this.clearSelection(); this.state = { ...this.state, contents: null, query: selected };
  await this.run('contents','captureDestinations',{ kind, ...selected },raw => {
   const data = validateCaptureDestinationCollection(raw,{ projectId, kind, ...selected });
   if (!data) throw new Error('Invalid destination page');
   this.state = { ...this.state, contents: data, query: { ...selected,page: data.page } };
  });
 }
 async selectContent(id: string): Promise<void> {
  if (!this.usable()) return;
  const content = this.state.contents?.items.find(row => row.id === id);
  if (!content) return;
  this.clearSelection(); this.state = { ...this.state, content }; await this.loadParents();
 }
 async loadParents(page = 1): Promise<void> {
  if (!this.usable() || !this.state.content || !validPage(page)) return;
  const selected = target(this.state.content), title = this.state.content.title, projectId = this.scope.projectId!;
  this.clearParent(); this.state = { ...this.state, parents: null };
  await this.run('parents','captureParents',{ target: selected, page },raw => {
   const data = validateCaptureParentPage(raw,{ projectId,target: selected,page });
   if (!data || data.content.title !== title) throw new Error('Invalid parent page');
   this.state = { ...this.state, parents: data };
  });
 }
 async selectParent(id: string): Promise<void> {
  if (!this.usable()) return;
  const parent = this.state.parents?.items.find(row => row.id === id);
  if (!parent) return;
  this.clearParent(); this.state = { ...this.state, parent }; await this.loadEntries();
 }
 async loadEntries(page = 1): Promise<void> {
  if (!this.usable() || !this.state.content || !this.state.parent || !validPage(page)) return;
  const selected = target(this.state.content), title = this.state.content.title, parent = this.state.parent;
  const parentId = parent.id, projectId = this.scope.projectId!;
  this.clearGap(); this.state = { ...this.state, entries: null, gaps: [] };
  await this.run('entries','captureEntries',{ target: selected,parentId,page },raw => {
   const data = validateCaptureEntryPage(raw,{ projectId,target: selected,parentId,page });
   if (!data || data.content.title !== title || !sameParent(data.parent,parent) || data.total !== parent.entryCount)
    throw new Error('Invalid entry page');
   this.state = { ...this.state, entries: data, gaps: gaps(data) };
  });
 }
 selectGap(position: number): void {
  if (!this.usable()) return;
  const gap = this.state.gaps.find(row => row.position === position);
  if (!gap) return;
  this.retire(); this.clearGap(); this.state = { ...this.state, gap, loading: null, error: '', stale: false }; this.changed();
 }
 async review(): Promise<void> {
  if (!this.usable() || !this.state.content || !this.state.gap) return;
  const content = this.state.content, gap = this.state.gap;
  const selected = destination(content,gap), projectId = this.scope.projectId!;
  this.state = { ...this.state, review: null, destination: null };
  await this.run('review','captureDestinationReview',{ destination: selected },raw => {
   const data = validateCaptureDestinationReview(raw,{ projectId,destination: selected });
   // Equal fences must describe the same previously checked labels and geometry.
   if (!data || data.content.title !== content.title || !sameGap(data.gap,gap)) throw new Error('Invalid destination review');
   this.state = { ...this.state, review: data, destination: selected };
  });
 }
 dispose(): void {
  this.retire(); this.active = false; this.state = empty(this.state.kind,false);
 }
}
