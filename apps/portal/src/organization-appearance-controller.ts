import {
  canonicalAppearanceProposal, validateAppearanceChoice, validateAppearanceOperationReceipt, validateOrganizationAppearance,
  type AppearanceChoice, type AppearanceOperationReceipt, type AppearanceProposal, type OrganizationAppearance,
} from '@ossie/shared';
import { api, ApiError } from './api';
export type OrganizationAppearanceContext = { actorId(): string | null; canRead(): boolean; canManage(): boolean; online(): boolean };
export type OrganizationAppearanceChoices = { internal: AppearanceChoice; publication: AppearanceChoice };
export type OrganizationAppearanceView = {
  current: OrganizationAppearance | null; choices: OrganizationAppearanceChoices | null;
  phase: 'idle' | 'loading' | 'saving' | 'unknown' | 'checking' | 'confirmed' | 'failed';
  operation: AppearanceOperationReceipt | null; error: string; accessDenied: boolean; managementDenied: boolean; reviewRequired: boolean;
};
type Attempt = { operationId: string; actorId: string; proposal: AppearanceProposal; canonical: string; baseline: OrganizationAppearance };
const initial = (): OrganizationAppearanceView => ({ current: null, choices: null, phase: 'idle', operation: null, error: '', accessDenied: false, managementDenied: false, reviewRequired: false });
const choices = (value: OrganizationAppearance): OrganizationAppearanceChoices => ({ internal: { preset: value.internal.preset, fontPair: value.internal.fontPair }, publication: { preset: value.publication.preset, fontPair: value.publication.fontPair } });
const equal = (a: OrganizationAppearanceChoices, b: OrganizationAppearanceChoices) => a.internal.preset === b.internal.preset && a.internal.fontPair === b.internal.fontPair && a.publication.preset === b.publication.preset && a.publication.fontPair === b.publication.fontPair;
async function digest(canonical: string) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical)))].map(byte => byte.toString(16).padStart(2, '0')).join(''); }
/** Local previews never change confirmed choices; uncertain writes retain one frozen identity. */
export class OrganizationAppearanceController {
  view: OrganizationAppearanceView = initial();
  private disposed = false; private actorId: string | null; private attempt: Attempt | null = null;
  private loading = false; private sequence = 0; private verified = false; private freshReview = false;
  private recovered: AppearanceOperationReceipt | null = null;
  private lastRead: OrganizationAppearance | null = null; private cancelRequest: (() => void) | null = null;
  constructor(private organizationId: string, private context: OrganizationAppearanceContext, private changed: () => void, private request: typeof api = api) { this.actorId = context.actorId(); }
  private publish(patch: Partial<OrganizationAppearanceView>) { if (!this.disposed) { this.view = { ...this.view, ...patch }; this.changed(); } }
  private clearAccess() {
    if (this.disposed || this.view.accessDenied) return;
    this.sequence++; this.attempt = null; this.loading = false; this.verified = false; this.freshReview = false; this.lastRead = null; this.recovered = null;
    this.cancelRequest?.(); this.publish({ ...initial(), phase: 'failed', accessDenied: true, error: 'This Organization appearance is unavailable.' });
  }
  private readable() {
    if (this.disposed || this.view.accessDenied) return false;
    if (!this.actorId || this.context.actorId() !== this.actorId || !this.context.canRead()) { this.clearAccess(); return false; }
    return true;
  }
  private current(sequence: number) { return !this.disposed && sequence === this.sequence && this.readable(); }
  private async receive(path: string, body?: unknown): Promise<unknown> {
    let cancel!: () => void;
    const cancelled = new Promise<never>((_, reject) => { cancel = () => reject(new Error('Appearance request closed.')); });
    this.cancelRequest = cancel;
    const deadline = setTimeout(cancel, 30000);
    try { return await Promise.race([this.request<unknown>(path, body), cancelled]); }
    finally { clearTimeout(deadline); if (this.cancelRequest === cancel) this.cancelRequest = null; }
  }
  async load(): Promise<void> {
    if (!this.readable() || this.attempt || this.loading) return;
    if (!this.context.online()) { this.verified = false; this.freshReview = false; this.publish({ current: null, phase: 'failed', error: 'Reconnect to review saved appearance.' }); return; }
    const sequence = ++this.sequence, before = this.lastRead;
    this.loading = true; this.verified = false; this.freshReview = false;
    this.publish({ current: null, phase: 'loading', error: '' });
    try {
      if (!this.current(sequence)) return;
      const value = validateOrganizationAppearance(await this.receive(`/api/organizations/${encodeURIComponent(this.organizationId)}/appearance`));
      if (!this.current(sequence)) return;
      if (!value || value.organization.id !== this.organizationId) throw new Error('Appearance scope could not be confirmed.');
      const candidates = this.view.choices, recovered = this.recovered;
      const dirty = !!(before && candidates && !equal(candidates, choices(before)));
      // Clean refreshes follow saved state. Unsaved/recovered proposals require review
      // before they can overwrite a newer confirmed revision.
      const needsReview = this.view.reviewRequired || !!(recovered
        ? candidates && (recovered.revision !== value.revision || !equal(candidates, choices(value)))
        : dirty && before!.revision !== value.revision);
      this.lastRead = value; this.verified = true; this.freshReview = true; this.recovered = null;
      this.publish({ current: structuredClone(value), choices: candidates && (dirty || recovered) ? candidates : choices(value), phase: recovered ? 'confirmed' : 'idle', managementDenied: !this.context.canManage() || !value.canManage, reviewRequired: needsReview, error: needsReview ? 'Review the current saved choices before applying your preview.' : '' });
    } catch (error) {
      if (!this.current(sequence)) return;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) this.clearAccess();
      else this.publish({ current: null, phase: 'failed', error: 'Saved appearance could not be loaded or confirmed. Your preview is preserved.' });
    } finally { if (this.current(sequence)) this.loading = false; }
  }
  stage(scope: 'internal' | 'publication', value: AppearanceChoice): void {
    if (!this.readable() || this.attempt || !this.view.choices || !this.context.canManage() || this.view.managementDenied) return;
    const selected = validateAppearanceChoice(value);
    if (!selected || !['internal', 'publication'].includes(scope)) { this.publish({ error: 'Choose an approved preset and whole font pair.' }); return; }
    this.publish({ choices: { ...this.view.choices, [scope]: selected }, operation: null, phase: this.loading ? 'loading' : 'idle', error: this.view.reviewRequired ? 'Review the current saved choices before applying your preview.' : '' });
  }
  cancel(): void {
    if (!this.readable() || this.attempt || !this.verified || !this.view.current) return;
    this.publish({ choices: choices(this.view.current), operation: null, phase: 'idle', error: this.view.reviewRequired ? 'Review the current saved choices before saving.' : '' });
  }
  /** Explicitly acknowledges a successful fresh read; a stale pre-conflict value cannot qualify. */
  review(): void {
    if (!this.readable() || this.attempt || this.loading || !this.verified || !this.freshReview || !this.view.current) return;
    this.publish({ reviewRequired: false, phase: 'idle', error: '' });
  }
  async save(): Promise<AppearanceOperationReceipt | null> {
    if (!this.readable() || this.attempt || this.loading) return null;
    if (!this.context.canManage() || this.view.managementDenied || !this.view.current?.canManage) {
      this.publish({ managementDenied: true, error: 'Only an Organization Admin may save appearance.' }); return null;
    }
    if (!this.context.online()) { this.publish({ error: 'Reconnect before saving appearance. Your preview is preserved.' }); return null; }
    if (!this.verified || !this.view.current || !this.view.choices || this.view.reviewRequired) {
      this.publish({ error: 'Load and review current saved appearance before saving.' }); return null;
    }
    if (equal(this.view.choices, choices(this.view.current))) { this.publish({ phase: 'idle', operation: null, error: 'There are no appearance changes to save.' }); return null; }
    let canonical: string, proposal: AppearanceProposal;
    try { canonical = canonicalAppearanceProposal({ expectedRevision: this.view.current.revision, ...this.view.choices }); proposal = JSON.parse(canonical) as AppearanceProposal; }
    catch { this.publish({ error: 'Choose approved appearance presets and whole font pairs.' }); return null; }
    Object.freeze(proposal.internal); Object.freeze(proposal.publication); Object.freeze(proposal);
    const attempt: Attempt = { operationId: crypto.randomUUID(), actorId: this.actorId!, proposal, canonical, baseline: structuredClone(this.view.current) };
    this.attempt = attempt; this.freshReview = false;
    this.publish({ phase: 'saving', operation: null, error: '' });
    return this.resolve(attempt, false);
  }
  async check(): Promise<AppearanceOperationReceipt | null> {
    if (!this.readable() || !this.attempt || this.view.phase !== 'unknown') return null;
    if (!this.context.online()) { this.publish({ error: 'Reconnect to check the exact appearance operation.' }); return null; }
    const attempt = this.attempt; this.publish({ phase: 'checking', error: '' }); return this.resolve(attempt, true);
  }
  private async accept(raw: unknown, attempt: Attempt): Promise<AppearanceOperationReceipt | null> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.getPrototypeOf(raw) !== Object.prototype || Reflect.ownKeys(raw).length !== 1 || !Object.hasOwn(raw, 'receipt')) throw new Error('Unconfirmed appearance receipt.');
    const value = (raw as { receipt: unknown }).receipt;
    if (value === null) return null;
    const receipt = validateAppearanceOperationReceipt(value);
    if (!receipt || receipt.organizationId !== this.organizationId || receipt.actor.id !== attempt.actorId || receipt.operationId !== attempt.operationId || canonicalAppearanceProposal(receipt.proposal) !== attempt.canonical || receipt.proposalDigest !== await digest(attempt.canonical)) throw new Error('Unconfirmed appearance receipt.');
    const changedScopes = (['internal', 'publication'] as const).filter(scope =>
      attempt.baseline[scope].preset !== attempt.proposal[scope].preset || attempt.baseline[scope].fontPair !== attempt.proposal[scope].fontPair);
    if (receipt.changed !== (changedScopes.length > 0)) throw new Error('Unconfirmed appearance change.');
    for (const scope of ['internal', 'publication'] as const) {
      const saved = receipt[scope];
      if (changedScopes.includes(scope) ? saved.savedAt !== receipt.committedAt || saved.savedBy?.id !== receipt.actor.id || saved.savedBy.name !== receipt.actor.name
        : JSON.stringify(saved) !== JSON.stringify(attempt.baseline[scope])) throw new Error('Unconfirmed appearance attribution.');
    }
    return receipt;
  }
  private async resolve(attempt: Attempt, checking: boolean): Promise<AppearanceOperationReceipt | null> {
    if (!this.readable() || this.attempt !== attempt) return null;
    if (!checking && (!this.context.canManage() || this.view.managementDenied || !this.context.online())) {
      this.attempt = null; this.publish({ phase: 'failed', managementDenied: !this.context.canManage() || this.view.managementDenied, error: 'Review your access and connection before saving appearance.' }); return null;
    }
    let received = false;
    try {
      const path = `/api/organizations/${encodeURIComponent(this.organizationId)}/appearance-operations/${attempt.operationId}`;
      const raw = await this.receive(path, checking ? undefined : structuredClone(attempt.proposal));
      if (!this.readable() || this.attempt !== attempt) return null;
      received = true;
      const receipt = await this.accept(raw, attempt);
      // SHA verification yields: current actor, authority and identity must still match afterwards.
      if (!this.readable() || this.attempt !== attempt) return null;
      if (!receipt) {
        if (!checking) throw new Error('Unconfirmed appearance receipt.');
        this.attempt = null; this.verified = false; this.freshReview = false;
        this.publish({ current: null, reviewRequired: true, phase: 'failed', error: 'This operation was not applied. Load and review saved appearance before explicitly saving again.' });
        await this.load(); return null;
      }
      this.attempt = null;
      if (checking) {
        // An exact operation outcome may precede a later Admin change. Its receipt
        // proves that outcome, while only a fresh GET can establish current settings.
        this.recovered = receipt; this.verified = false; this.freshReview = false;
        this.publish({ current: null, choices: { internal: { ...attempt.proposal.internal }, publication: { ...attempt.proposal.publication } }, operation: structuredClone(receipt), phase: 'confirmed', error: '', managementDenied: this.view.managementDenied || !this.context.canManage() });
        await this.load();
        if (!this.readable()) return null;
        return structuredClone(receipt);
      }
      this.verified = true; this.freshReview = true;
      const current: OrganizationAppearance = { organization: attempt.baseline.organization, canManage: this.context.canManage() && !this.view.managementDenied, revision: receipt.revision, internal: receipt.internal, publication: receipt.publication };
      this.lastRead = current;
      this.publish({ current: structuredClone(current), choices: choices(current), operation: structuredClone(receipt), phase: 'confirmed', error: receipt.changed ? '' : 'Appearance was already saved; no settings or Audit change was made.', reviewRequired: false, managementDenied: !current.canManage });
      return structuredClone(receipt);
    } catch (error) {
      if (!this.readable() || this.attempt !== attempt) return null;
      if (error instanceof ApiError && [401, 404].includes(error.status) || checking && error instanceof ApiError && error.status === 403) this.clearAccess();
      else if (!checking && !received && error instanceof ApiError && error.status === 409) {
        this.attempt = null; this.verified = false; this.freshReview = false;
        this.publish({ current: null, phase: 'failed', reviewRequired: true, error: 'Another Admin changed appearance. Load and review the current saved choices.' });
        await this.load();
      } else if (checking || received || !(error instanceof ApiError) || !error.status || error.status >= 500) {
        this.verified = false; this.freshReview = false;
        this.publish({ current: null, phase: 'unknown', managementDenied: this.view.managementDenied || !this.context.canManage(), error: 'Appearance is not confirmed. Check this exact operation before another save.' });
      } else {
        this.attempt = null;
        this.publish({ phase: 'failed', managementDenied: this.view.managementDenied || !this.context.canManage() || error.status === 403, error: 'Appearance was not saved. Your preview is preserved.' });
      }
      return null;
    }
  }
  contextChanged(): void {
    if (!this.readable()) return;
    if (!this.context.canManage()) this.publish({ managementDenied: true });
  }
  dispose(): void {
    this.disposed = true; this.sequence++; this.attempt = null; this.loading = false; this.verified = false; this.freshReview = false; this.lastRead = null; this.recovered = null;
    this.cancelRequest?.(); this.cancelRequest = null; this.view = initial();
  }
}
