import { formatFileSize } from "@ossie/ui/lib/file-size";
import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState } from 'react';
import { documentExportFilename, type DocumentExportFormat, type DocumentExportOptions, type DocumentExportSource, type DocumentPublication } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { appearancePresets, appearanceFontPairs } from '@ossie/ui/lib/appearance';
import { Checkbox } from '@ossie/ui/components/checkbox';
import { RadioGroup, RadioGroupItem } from '@ossie/ui/components/radio-group';
import { Field } from '@ossie/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { DocumentExportController, type DocumentExportView } from './document-export-controller';
import { DocumentPdfOptions, defaultDocumentPdfOptions } from './DocumentPdfOptions';
import './document-export.css';
import { publicationTimestamp } from './publication-timestamp';

type Props = { contentId: string; projectId: string; publications: DocumentPublication[]; initialPublicationId?: string; active: boolean; busy: boolean; actionContainer?: HTMLElement | null; onAccessLost(): void };
const defaults: DocumentExportOptions = { includeContents: true, includeSourceLinks: true, includeCaptions: true, themeColors: true };
const labels: Record<keyof DocumentExportOptions, string> = { includeContents: 'Table of contents', includeSourceLinks: 'Source page links', includeCaptions: 'Annotation captions', themeColors: 'Theme colors' };
const time = (value: string) => new Date(value).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC';

export function DocumentExportPanel(props: Props) {
  const id = useId();
  const [view, setView] = useState<DocumentExportView>({ review: null, reviewLoading: false, phase: 'idle', artifact: null, error: '' });
  const [source, setSource] = useState<DocumentExportSource | null>(null);
  const [options, setOptions] = useState<DocumentExportOptions>(defaults);
  const [format, setFormat] = useState<DocumentExportFormat>('pdf');
  const [pdf, setPdf] = useState(defaultDocumentPdfOptions);
  const [downloadStatus, setDownloadStatus] = useState('');
  const controller = useRef<DocumentExportController | null>(null);
  const objectUrls = useRef(new Set<string>());
  const initialPublication = useRef(props.initialPublicationId);
  const lost = useRef(props.onAccessLost); lost.current = props.onAccessLost;
  const mounted = useRef(false);
  const active = useRef(props.active); active.current = props.active;
  useEffect(() => {
    mounted.current = true;
    const runtime = new DocumentExportController(props.contentId, props.projectId, () => {
      if (mounted.current) setView({ ...runtime.view });
    }, () => lost.current());
    controller.current = runtime;
    setSource(null); setOptions(defaults); setFormat('pdf'); setPdf(defaultDocumentPdfOptions); setDownloadStatus(''); setView({ ...runtime.view });
    return () => { mounted.current = false; runtime.dispose(); for (const url of objectUrls.current) URL.revokeObjectURL(url); objectUrls.current.clear(); if (controller.current === runtime) controller.current = null; };
  }, [props.contentId, props.projectId]);
  useEffect(() => {
    if (initialPublication.current === props.initialPublicationId) return;
    initialPublication.current = props.initialPublicationId;
    controller.current?.cancel(); setSource(null); setDownloadStatus('');
  }, [props.initialPublicationId]);
  useEffect(() => {
    const runtime = controller.current;
    if (!runtime) return;
    if (!props.active) { runtime.pause(); setDownloadStatus(''); return; }
    void runtime.loadReview();
    const refresh = () => { if (active.current && document.visibilityState === 'visible') void runtime.loadReview(); };
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh); runtime.pause(); };
  }, [props.active, props.contentId, props.projectId, props.initialPublicationId]);
  const review = view.review;
  const publications = [...props.publications];
  if (review?.publication && !publications.some(item => item.id === review.publication!.id)) publications.push(review.publication);
  useEffect(() => {
    if (source || !review) return;
    const publication = props.initialPublicationId ? publications.find(item => item.id === props.initialPublicationId) : review.publication;
    // An explicitly requested retained copy must never fall back to a newer one.
    if (props.initialPublicationId && !publication) return;
    if (publication) setSource({ kind: 'publication', publicationId: publication.id });
    else if (review.canExportDraft) setSource({ ...review.draft.source });
  }, [review, source, props.initialPublicationId, props.publications]);
  const preparing = view.phase === 'preparing' || view.phase === 'checking-download';
  const disabled = !props.active || props.busy || preparing;
  const chosen = source?.kind === 'publication' ? publications.find(item => item.id === source.publicationId) : null;
  const sourceValue = source?.kind === 'draft' ? 'draft' : source?.publicationId ?? '';
  const staleDraft = source?.kind === 'draft' && review && JSON.stringify(source) !== JSON.stringify(review.draft.source);
  const formatLabel = format === 'pdf' ? 'PDF' : format === 'html' ? 'HTML' : 'Markdown';
  const downloadLabel = format === 'pdf' ? 'PDF' : `${formatLabel} ZIP`;
  const outputName = source && review ? documentExportFilename(chosen?.title ?? review.draft.title, source, format) : '';
  function changedConfiguration() {
    const runtime = controller.current;
    runtime?.cancel(); setDownloadStatus('');
    // Cancellation after a failed response must not leave preparation with an unverified review.
    if (props.active && runtime) void runtime.loadReview();
  }
  function changeSource(value: string) {
    changedConfiguration();
    setSource(value === 'draft' ? review?.canExportDraft ? { ...review.draft.source } : null : { kind: 'publication', publicationId: value });
  }
  async function prepare() {
    const runtime = controller.current;
    if (!active.current || !runtime || !source || !review) return;
    setDownloadStatus('');
    const common = { source, publicationTheme: review.publicationTheme, publicationFontPair: review.publicationFontPair, options };
    await runtime.prepare(format === 'pdf' ? { ...common, format, pdf } : { ...common, format });
  }
  async function download() {
    const runtime = controller.current;
    if (!active.current || !runtime) return;
    setDownloadStatus('');
    const artifact = await runtime.authorizeDownload();
    if (!artifact || !mounted.current || !active.current || runtime !== controller.current) return;
    const url = URL.createObjectURL(new Blob([new Uint8Array(artifact.bytes)], { type: artifact.proposal.format === 'pdf' ? 'application/pdf' : 'application/zip' }));
    objectUrls.current.add(url);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = artifact.filename;
    document.body.append(anchor); anchor.click(); anchor.remove();
    // The browser has received the download request; it does not report a completed save.
    window.setTimeout(() => { URL.revokeObjectURL(url); objectUrls.current.delete(url); }, 1000);
    setDownloadStatus('Download requested. Check your browser’s downloads.');
  }
  const actions = <div className="document-export-actions">
    {view.error && <div className="document-export-error" role="alert"><h3>Export could not be confirmed</h3><p>{view.error}</p><Button variant="neutral" disabled={disabled || view.reviewLoading} onClick={() => void controller.current?.loadReview()}>Refresh source review</Button></div>}
    {staleDraft && <div className="document-export-stale" role="status"><p>The saved Draft changed. Choose its current saved copy before preparing another export.</p><Button variant="neutral" disabled={disabled} onClick={() => changeSource('draft')}>Use current saved Draft</Button></div>}
    {view.phase === 'preparing' && <div className="document-export-action-summary"><h3 role="status" aria-busy="true">Preparing {format === 'pdf' ? 'your PDF' : `packaged ${formatLabel}`}…</h3><Button variant="neutral" onClick={() => controller.current?.cancel()}>Cancel export</Button></div>}
    {view.artifact && <div className="document-export-action-summary"><h3 role="status">Your {formatLabel} file is ready</h3>
      {/* Keep native focus while reauthorizing existing bytes. Completion must
          not take focus back if the user moves to another dialog control. */}
      <Button disabled={disabled || view.reviewLoading} focusableWhenDisabled={view.phase === 'checking-download'} onClick={() => void download()}>{view.phase === 'checking-download' ? 'Checking download access…' : `Download ${downloadLabel}`}</Button></div>}
    {downloadStatus && <p role="status">{downloadStatus}</p>}
    {!view.artifact && view.phase !== 'preparing' && <Button disabled={disabled || !review || !source || !!staleDraft || view.reviewLoading || !!view.error} onClick={() => void prepare()}>Prepare {downloadLabel}</Button>}
  </div>;
  return <section className="document-export-panel" aria-label="Document Export configuration">
    <h2>Export a portable copy</h2>
    <p>{format === 'pdf' ? 'PDF includes the selected content, images and print layout. Animations appear as still frames.' : format === 'html' ? 'Packaged HTML includes local images, fonts and reading controls. Extract the ZIP and open index.html.' : 'Packaged Markdown includes an editable guide.md and local media. Extract the ZIP and open guide.md in a Markdown reader.'}</p>
    <Field id={`${id}-source`} label="Export source">
      <Select value={sourceValue} onValueChange={value => changeSource(String(value))} disabled={disabled || !review}>
        <SelectTrigger id={`${id}-source`}><SelectValue>{source?.kind === 'draft' ? 'Unpublished saved Draft' : chosen ? `${chosen.title} · Published ${publicationTimestamp(chosen.publishedAt)}` : 'Choose a source'}</SelectValue></SelectTrigger>
        <SelectContent>{publications.map(item => <SelectItem key={item.id} value={item.id}>{item.title} · Published {publicationTimestamp(item.publishedAt)}</SelectItem>)}{review?.canExportDraft && <SelectItem value="draft">Unpublished saved Draft</SelectItem>}</SelectContent>
      </Select>
    </Field>
    {source?.kind === 'draft' ? <div className="document-share-publication"><h3>Unpublished saved Draft</h3><p>Unsaved browser edits are excluded. Reviewed saved copy: generation {source.generation}, revision {source.revision}.</p>{review && <p>Latest saved copy: {time(review.draft.savedAt)}</p>}</div> : chosen && <div className="document-share-publication"><h3>{chosen.title}</h3><p>Published {publicationTimestamp(chosen.publishedAt)}. Public Link expiry or revocation does not prevent authorized export.</p></div>}

    <fieldset className="document-export-format-group" disabled={disabled}><legend>Format</legend>
      <RadioGroup disabled={disabled} value={format} onValueChange={value => { if (value === 'pdf' || value === 'html' || value === 'markdown') { changedConfiguration(); setFormat(value); } }} className="document-export-formats">
        <label className="document-export-format"><RadioGroupItem value="pdf" /><span><strong>PDF</strong><small>Ready to print</small></span></label>
        <label className="document-export-format"><RadioGroupItem value="html" /><span><strong>HTML</strong><small>Standalone page</small></span></label>
        <label className="document-export-format"><RadioGroupItem value="markdown" /><span><strong>Markdown</strong><small>Text and local media</small></span></label>
      </RadioGroup>
    </fieldset>
    {format === 'pdf' && <DocumentPdfOptions id={id} value={pdf} disabled={disabled} onChange={value => { changedConfiguration(); setPdf(value); }} />}
    <fieldset disabled={disabled} className="document-export-options"><legend>Include in the file</legend>{(Object.keys(labels) as (keyof DocumentExportOptions)[]).map(key => <label key={key}><Checkbox disabled={disabled} checked={options[key]} onCheckedChange={checked => { changedConfiguration(); setOptions(value => ({ ...value, [key]: checked })); }} />{key === 'themeColors' && format === 'markdown' ? 'Theme colors for annotations' : labels[key]}</label>)}</fieldset>
    {review && <p>{format === 'markdown' ? `Annotation theme: ${appearancePresets[review.publicationTheme].label}. Your Markdown reader chooses page appearance and fonts.` : `Publication theme: ${appearancePresets[review.publicationTheme].label}. Font pair: ${appearanceFontPairs[review.publicationFontPair].label}. Fonts remain included when theme colors are disabled.`}</p>}
    {outputName && <div className="document-export-output"><strong>Output filename</strong><p className="document-export-filename">{outputName}</p>{format === 'pdf' && <p>{pdf.pageSize.toUpperCase()} · {pdf.orientation === 'portrait' ? 'Portrait' : 'Landscape'} · {pdf.imageQuality === 'original' ? 'Original resolution' : 'Compact'} · {pdf.includeCover ? 'Cover page included' : 'No cover page'}</p>}</div>}
    {!view.error && <Button variant="neutral" disabled={disabled || view.reviewLoading} onClick={() => void controller.current?.loadReview()}>Refresh source review</Button>}
    <p className="document-share-notice">Crop and Blur retain original image pixels. A downloaded copy remains available independently of later access changes.</p>
    {view.reviewLoading && <p role="status">Reviewing the saved source and current permission…</p>}
    {view.phase === 'preparing' && <p>Gathering the selected content and verified media. Download becomes available after the whole file is confirmed.</p>}
    {view.artifact && <div className="document-export-result"><h3>Prepared file details</h3><p className="document-export-filename">{view.artifact.filename}</p><p>{formatFileSize(view.artifact.bytes.byteLength)} · {view.artifact.proposal.source.kind === 'draft' ? 'Unpublished saved Draft' : 'Immutable Publication'} · {appearancePresets[view.artifact.proposal.publicationTheme].label}</p>{view.artifact.proposal.format !== 'markdown' && <p>Packaged font pair: {appearanceFontPairs[view.artifact.proposal.publicationFontPair].label}.</p>}{view.artifact.proposal.format === 'pdf' && <p>{view.artifact.proposal.pdf.pageSize.toUpperCase()} · {view.artifact.proposal.pdf.orientation === 'portrait' ? 'Portrait' : 'Landscape'} · {view.artifact.proposal.pdf.imageQuality === 'original' ? 'Original resolution' : 'Compact'}</p>}</div>}
    {props.active && (props.actionContainer ? createPortal(actions, props.actionContainer) : actions)}
  </section>;
}
