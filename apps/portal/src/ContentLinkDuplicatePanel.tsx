import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { validateDocumentLinkCreateProposal, validateDemoLinkCreateProposal, type DocumentLink, type DemoLink, type DocumentPublication, type DemoPublication, type ProjectLinkTarget } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import { Textarea } from '@ossie/ui/components/textarea';
import { ProjectLinkTargetPicker } from './ProjectLinkTargetPicker';
import { ProjectLinkTargetsController, type LinkTargetsView } from './link-targets-controller';
import { linkUrl, utcExpiry } from './link-review-validation';
import type { useLinkDuplicate } from './useLinkDuplicate';

type Props = {
 original: DocumentLink | DemoLink; publication: DocumentPublication | DemoPublication;
 originalUrl: string; duplicate: ReturnType<typeof useLinkDuplicate>; online: boolean;
 onBack(): void;
};
const initialTargets = (): LinkTargetsView => ({ query: { kind: 'all', q: '', page: 1 }, data: null,
 loading: false, verified: false, denied: false, error: '' });
const timestamp = (value: string) => new Date(value).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC';
const linkStatus = (link: DocumentLink | DemoLink) => link.revokedAt ? 'Revoked' : link.expiresAt && Date.parse(link.expiresAt) <= Date.now() ? 'Expired' : 'Active at original review';
/** Form defaults belong to the original; the separate runtime owns the new Link outcome. */
export function ContentLinkDuplicatePanel(props: Props) {
 const { original, publication, duplicate } = props;
 const retained = duplicate.busy && duplicate.view.snapshot.view?.proposal?.action === 'create' ? duplicate.view.snapshot.view.proposal.value : null;
 const [name, setName] = useState(retained?.name ?? original.name), [slug, setSlug] = useState(retained?.slug ?? original.slug.slice(0, 58).replace(/-$/, '') + '-copy');
 const copiedExpiry = original.expiresAt?.slice(0, 16) ?? '';
 const [expiry, setExpiry] = useState(retained ? retained.expiresAt?.slice(0, 16) ?? '' : copiedExpiry), [errors, setErrors] = useState<Record<string,string>>({});
 const [needsReview, setNeedsReview] = useState(false), [started, setStarted] = useState(duplicate.busy), [picked, setPicked] = useState(!!retained && duplicate.view.selection?.publication.id !== publication.id);
 const [targets, setTargets] = useState<LinkTargetsView>(initialTargets);
 const discovery = useRef<ProjectLinkTargetsController | null>(null);
 const heading = useRef<HTMLHeadingElement>(null), nameInput = useRef<HTMLInputElement>(null), slugInput = useRef<HTMLInputElement>(null), expiryInput = useRef<HTMLInputElement>(null);
 const [copy, setCopy] = useState(''), [copying, setCopying] = useState(false);
 const alive = useRef(true), copySequence = useRef(0);
 useEffect(() => {
  alive.current = true;
  const controller = new ProjectLinkTargetsController(original.projectId, () => { if (alive.current) setTargets({ ...controller.view }); }, () => {
   if (alive.current) duplicate.accessLost();
  });
  discovery.current = controller;
  void controller.load();
  // The original immutable label is shown in its own review, not as a discovered current title.
  if (!duplicate.busy) void duplicate.select({ content: { id: original.contentId, projectId: original.projectId, kind: original.kind, title: publication.title },
   publication: { id: publication.id, publishedAt: publication.publishedAt } });
  return () => { alive.current = false; copySequence.current++; controller.dispose(); discovery.current = null; duplicate.pause(); };
 }, [original.id, original.projectId]);
 const { view } = duplicate;
 const operation = view.snapshot.view;
 const phase = started ? operation?.phase ?? 'idle' : 'idle';
 const receipt = started && operation?.phase === 'confirmed' && operation.operation?.action === 'create' ? operation.operation.link : null;
 const selected = view.selection;
 const readOnly = !!view.review && (!view.review.canManage || !!operation?.managementDenied);
 const locked = duplicate.busy || readOnly || !!receipt || view.denied;
 const newUrl = receipt && view.review ? linkUrl(view.review.publicBaseUrl, receipt) : '';
 const futureUrl = view.review && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 2 && slug.length <= 63
  ? linkUrl(view.review.publicBaseUrl, { path: { organizationSlug: view.review.organizationSlug, projectSlug: view.review.projectSlug, linkSlug: slug } }) : '';
 const failedSlug = phase === 'failed' && /slug or URL has already been used/i.test(operation?.error ?? '') && operation?.proposal?.action === 'create'
  ? operation.proposal.value.slug : null;
 const collision = failedSlug === slug ? 'This slug has already been used. Choose a different slug; used URLs are never reassigned.' : '';
 useLayoutEffect(() => {
  if (phase === 'failed') {
   // Keep a server slug rejection beside its editable field and inline error.
   if (failedSlug) slugInput.current?.focus();
  } else if (phase !== 'idle') heading.current?.focus();
  else nameInput.current?.focus();
 }, [phase, failedSlug]);
 useEffect(() => { copySequence.current++; setCopy(''); setCopying(false); }, [newUrl]);
 const choose = (target: ProjectLinkTarget) => {
  if (locked || duplicate.busy) return;
  setStarted(false); setNeedsReview(false); setPicked(true); setErrors({});
  void duplicate.select(target);
 };
 async function submit() {
  const next: Record<string,string> = {};
  if (!name.trim() || name.length > 255 || name.includes('\0')) next.name = 'Enter a Link name between 1 and 255 characters.';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 63) next.slug = 'Use 2–63 lowercase letters, numbers and single hyphens.';
  if (collision) next.slug = collision;
  let expiresAt: string | null = null;
  try {
   expiresAt = retained && expiry === (retained.expiresAt?.slice(0, 16) ?? '') ? retained.expiresAt : expiry === copiedExpiry ? original.expiresAt : utcExpiry(expiry);
   if (expiresAt && Date.parse(expiresAt) <= Date.now()) next.expiry = 'Choose a future UTC date and time, or clear expiry.';
  } catch { next.expiry = 'Enter a valid UTC date and time.'; }
  if (!selected) next.target = 'Review a published target before creating the new Link.';
  setErrors(next);
  if (Object.keys(next).length) {
   (next.name ? nameInput.current : next.slug ? slugInput.current : next.expiry ? expiryInput.current : heading.current)?.focus(); return;
  }
  if (locked || !props.online || !view.verified || view.loading || !view.review?.canManage || needsReview || !selected) return;
  const validate = selected.kind === 'document' ? validateDocumentLinkCreateProposal : validateDemoLinkCreateProposal;
  const proposal = validate({ publicationId: selected.publication.id, name, slug, expiresAt });
  setNeedsReview(true); setStarted(true);
  await duplicate.create(proposal);
 }
 async function reviewCurrent() {
  await duplicate.refresh();
  if (alive.current) setNeedsReview(false);
 }
 async function copyNew() {
  if (!newUrl || copying || duplicate.busy || view.denied) return;
  const sequence = ++copySequence.current;
  setCopying(true); setCopy('');
  try {
   if (!navigator.clipboard?.writeText) throw Error();
   await navigator.clipboard.writeText(newUrl);
   if (alive.current && sequence === copySequence.current) setCopy('New Link copied.');
  } catch { if (alive.current && sequence === copySequence.current) setCopy('Copy was blocked. Select the full URL below and copy it.'); }
  finally { if (alive.current && sequence === copySequence.current) setCopying(false); }
 }
 if (view.denied) return <>
  <div className="document-share-body"><DialogTitle ref={heading} tabIndex={-1}>Published target unavailable</DialogTitle><DialogDescription>The chosen content or current access could not be confirmed. Return to Share to review available Links.</DialogDescription></div>
  <div className="document-share-footer"><Button variant="neutral" onClick={props.onBack}>Back to Share</Button></div>
 </>;
 return <>
  <div className="document-share-body document-share-rename-body">
   <DialogTitle ref={heading} tabIndex={-1}>{receipt ? 'New Link created' : phase === 'pending' ? 'Creating new Link' : phase === 'unknown' ? 'New Link not confirmed' : phase === 'failed' ? 'Couldn’t create new Link' : 'Duplicate shared Link'}</DialogTitle>
   <DialogDescription>Create a separate public Link to a reviewed published copy. The original Link keeps its address, access and view history.</DialogDescription>
   {phase === 'unknown' && <p className="content-note">The new Link may already exist. Check this exact operation before another creation.</p>}
   <section className="document-share-publication"><strong>Original: {original.name}</strong><p>{original.kind === 'document' ? 'Document' : 'Demo'} · {linkStatus(original)}</p><p className="document-share-future">{props.originalUrl}</p><p>Serves “{publication.title}”, published {timestamp(publication.publishedAt)}.</p></section>
   {selected && <section className="document-share-publication"><strong>Published target: {selected.publication.title}</strong><p>{selected.kind === 'document' ? 'Document' : 'Demo'} · Published {timestamp(selected.publication.publishedAt)}</p><p>Draft edits and newer Publications will not switch this target.</p></section>}
   {view.loading && <p role="status" aria-busy="true">Verifying the selected published copy and current access…</p>}
   {view.error && <p className="form-error" role="alert">{view.error}</p>}
   {!receipt && <ProjectLinkTargetPicker projectId={original.projectId} view={targets} selected={picked ? selected?.descriptor ?? null : null}
    disabled={locked || view.loading || !props.online} onQuery={query => { if (!locked && props.online) void discovery.current?.load(query); }} onSelect={choose} />}
   {errors.target && <p className="form-error" role="alert">{errors.target}</p>}
   {!receipt && <form id="content-link-duplicate" className="document-share-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <Field id="content-link-duplicate-name" label="New Link name (required)" help="Use 1–255 characters. Only your team sees this name." error={errors.name}>
     <Input ref={nameInput} id="content-link-duplicate-name" value={name} maxLength={255} disabled={locked} aria-invalid={!!errors.name}
      aria-describedby={fieldDescription('content-link-duplicate-name', 'Use 1–255 characters. Only your team sees this name.', errors.name)} onChange={event => { setName(event.target.value); setErrors(previous => ({ ...previous, name: '' })); }} />
    </Field>
    <Field id="content-link-duplicate-slug" label="New public slug (required)" help="Project-unique, 2–63 lowercase letters, numbers and single hyphens. Used slugs stay reserved." error={errors.slug || collision}>
     <Input ref={slugInput} id="content-link-duplicate-slug" value={slug} maxLength={63} disabled={locked} aria-invalid={!!(errors.slug || collision)}
      aria-describedby={fieldDescription('content-link-duplicate-slug', 'Project-unique, 2–63 lowercase letters, numbers and single hyphens. Used slugs stay reserved.', errors.slug || collision)} onChange={event => { setSlug(event.target.value); setErrors(previous => ({ ...previous, slug: '' })); }} />
    </Field>
    {futureUrl && <p className="document-share-future">{futureUrl}</p>}
    <div className="document-share-publication"><strong>Public access</strong><p>Anyone who knows or guesses this URL can open it while active. The new Link gets its own view history, starting empty.</p></div>
    <Field id="content-link-duplicate-expiry" label="Expiry (optional)" help="UTC date and time. Clear it for no expiry; past dates must be corrected." error={errors.expiry}>
     <Input ref={expiryInput} id="content-link-duplicate-expiry" type="datetime-local" value={expiry} disabled={locked} aria-invalid={!!errors.expiry}
      aria-describedby={fieldDescription('content-link-duplicate-expiry', 'UTC date and time. Clear it for no expiry; past dates must be corrected.', errors.expiry)} onChange={event => { setExpiry(event.target.value); setErrors(previous => ({ ...previous, expiry: '' })); }} />
    </Field>
   </form>}
   {operation?.error && <p className="form-error" role="alert">{operation.error}</p>}
   {readOnly && <p className="content-note">Managing Links requires an Organization Admin or Project Owner. Exact outcome checking remains available with read access.</p>}
   {!props.online && <p className="content-note">Reconnect to review, create or check this Link.</p>}
   {!duplicate.busy && ((!receipt && needsReview) || !view.verified) && <Button variant="neutral" disabled={!props.online || view.loading} onClick={() => void reviewCurrent()}>Review selected target</Button>}
   {receipt && <section className="document-share-publication"><strong>Creation confirmed: {receipt.name}</strong><p>A separate {receipt.kind === 'document' ? 'Document' : 'Demo'} Link was created. Existing view history stays with the original.</p>
    {newUrl ? <><Field id="content-link-duplicate-url" label="New Link URL"><Textarea id="content-link-duplicate-url" value={newUrl} readOnly rows={3} /></Field><Button variant="neutral" disabled={copying || view.loading} onClick={() => void copyNew()}>{copying ? 'Copying…' : 'Copy new link'}</Button>{copy && <p role="status">{copy}</p>}</> : <p>Review current access to load the confirmed URL.</p>}
   </section>}
  </div>
  <div className="document-share-footer">
   <Button variant="neutral" disabled={duplicate.busy} onClick={props.onBack}>{receipt ? 'Done' : 'Cancel'}</Button>
   {phase === 'unknown' ? <Button disabled={!props.online} onClick={() => void duplicate.check()}>Check exact status</Button> : !receipt && <Button type="submit" form="content-link-duplicate" disabled={locked || !props.online || !view.verified || view.loading || !view.review?.canManage || needsReview || !!collision}>
    {phase === 'pending' ? 'Creating…' : phase === 'failed' ? 'Retry create' : 'Create new Link'}
   </Button>}
  </div>
 </>;
}
