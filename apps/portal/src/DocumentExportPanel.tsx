import { publishedVersionLabel } from "./published-version-label";
import { IconButton } from '@ossie/ui/components/icon-button';
import { DownloadActionIcon, DownloadFormatIcon, PreviewActionIcon } from '@ossie/ui/components/ossie-action-icons';
import { formatFileSize } from "@ossie/ui/lib/file-size";
import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState } from 'react';
import { documentExportFilename, type DocumentExportFormat, type DocumentExportOptions, type DocumentExportSource, type DocumentPublication } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { appearancePresets, appearanceFontPairs } from '@ossie/ui/lib/appearance';
import { Checkbox } from '@ossie/ui/components/checkbox';
import { Field } from '@ossie/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { DocumentExportController, type DocumentExportArtifact, type DocumentExportView } from './document-export-controller';
import { DocumentPdfPreview } from './DocumentPdfPreview';
import { DocumentPdfOptions, defaultDocumentPdfOptions } from './DocumentPdfOptions';
import './document-export.css';

type Props = { contentId: string; projectId: string; publications: DocumentPublication[]; initialPublicationId?: string; active: boolean; busy: boolean; actionContainer?: HTMLElement | null; onAccessLost(): void };
const defaults: DocumentExportOptions = { includeContents: true, includeSourceLinks: false, includeCaptions: true, themeColors: true };
const labels: Record<Exclude<keyof DocumentExportOptions, 'includeSourceLinks'>, string> = { includeContents: 'Table of contents', includeCaptions: 'Annotation captions', themeColors: 'Theme colors' };

export function DocumentExportPanel(props: Props) {
  const id = useId();
  const [view, setView] = useState<DocumentExportView>({ review: null, reviewLoading: false, phase: 'idle', artifact: null, error: '' });
  const [source, setSource] = useState<DocumentExportSource | null>(null);
  const [options, setOptions] = useState<DocumentExportOptions>(defaults);
  const [format, setFormat] = useState<DocumentExportFormat>('pdf');
  const [pdf, setPdf] = useState(defaultDocumentPdfOptions);
  const [downloadStatus, setDownloadStatus] = useState('');
  const [previewArtifact, setPreviewArtifact] = useState<DocumentExportArtifact | null>(null);
  const previewTrigger = useRef<HTMLButtonElement>(null);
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
    setSource(null); setOptions(defaults); setFormat('pdf'); setPdf(defaultDocumentPdfOptions); setDownloadStatus(''); setPreviewArtifact(null); setView({ ...runtime.view });
    return () => { mounted.current = false; runtime.dispose(); for (const url of objectUrls.current) URL.revokeObjectURL(url); objectUrls.current.clear(); if (controller.current === runtime) controller.current = null; };
  }, [props.contentId, props.projectId]);
  useEffect(() => {
    if (initialPublication.current === props.initialPublicationId) return;
    initialPublication.current = props.initialPublicationId;
    controller.current?.cancel(); setSource(null); setDownloadStatus(''); setPreviewArtifact(null);
  }, [props.initialPublicationId]);
  useEffect(() => {
    const runtime = controller.current;
    if (!runtime) return;
    if (!props.active) { runtime.pause(); setDownloadStatus(''); setPreviewArtifact(null); return; }
    void runtime.loadReview();
    const refresh = () => { if (active.current && document.visibilityState === 'visible') void runtime.loadReview(); };
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh); runtime.pause(); };
  }, [props.active, props.contentId, props.projectId, props.initialPublicationId]);
  const review = view.review;
  const publications = [...props.publications];
  if (review?.publication && !publications.some(item => item.id === review.publication!.id)) publications.push(review.publication);
  publications.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id.localeCompare(a.id));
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
  const canPrepare = !!(review && source && !staleDraft && !view.reviewLoading && !view.error);
  const currentPdf = view.artifact?.proposal.format === 'pdf' ? view.artifact : null;
  const preview = props.active && previewArtifact && previewArtifact === currentPdf &&
    (previewArtifact.proposal.source.kind === 'publication' || review?.canExportDraft) ? previewArtifact : null;
  function changedConfiguration() {
    const runtime = controller.current;
    runtime?.cancel(); setDownloadStatus(''); setPreviewArtifact(null);
    // Cancellation after a failed response must not leave preparation with an unverified review.
    if (props.active && runtime) void runtime.loadReview();
  }
  function changeSource(value: string) {
    changedConfiguration();
    setSource(value === 'draft' ? review?.canExportDraft ? { ...review.draft.source } : null : { kind: 'publication', publicationId: value });
  }
  async function prepare(openPreview = false) {
    const runtime = controller.current;
    if (!active.current || !runtime || !source || !review) return;
    setDownloadStatus('');
    // Legacy Publications may retain source URLs; the current Download UI never includes them.
    const common = { source, publicationTheme: review.publicationTheme, publicationFontPair: review.publicationFontPair, options: { ...options, includeSourceLinks: false } };
    const artifact = openPreview && currentPdf
      ? await runtime.authorizeDownload()
      : await runtime.prepare(format === 'pdf' ? { ...common, format, pdf } : { ...common, format });
    if (!artifact || !mounted.current || !active.current || runtime !== controller.current || runtime.view.artifact !== artifact) return;
    if (openPreview) setPreviewArtifact(artifact);
    else await download();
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
    {view.error && <div className="document-export-error" role="alert"><h3>Download couldn’t be prepared</h3><p>{view.error}</p><Button variant="neutral" disabled={disabled || view.reviewLoading} onClick={() => void controller.current?.loadReview()}>Try again</Button></div>}
    {staleDraft && <div className="document-export-stale" role="status"><p>The draft changed. Use the latest saved version to continue.</p><Button variant="neutral" disabled={disabled} onClick={() => changeSource('draft')}>Use latest saved draft</Button></div>}
    {view.phase === 'preparing' && <div className="document-export-action-summary"><h3 role="status" aria-busy="true">Preparing {format === 'pdf' ? 'your PDF' : `packaged ${formatLabel}`}…</h3><Button variant="neutral" onClick={() => controller.current?.cancel()}>Cancel</Button></div>}
    {view.artifact && <div className="document-export-action-summary"><h3 role="status">Your {formatLabel} file is ready</h3>
      {/* Keep native focus while reauthorizing existing bytes. Completion must
          not take focus back if the user moves to another dialog control. */}
      <IconButton label={view.phase === 'checking-download' ? 'Checking download access…' : `Download ${downloadLabel}`} disabled={disabled || view.reviewLoading} focusableWhenDisabled={view.phase === 'checking-download'} onClick={() => void download()}><DownloadActionIcon /></IconButton></div>}
    {downloadStatus && <p role="status">{downloadStatus}</p>}
    {!view.artifact && view.phase !== 'preparing' && <IconButton label={`Download ${downloadLabel}`} disabled={disabled || !canPrepare} onClick={() => void prepare()}><DownloadActionIcon /></IconButton>}
  </div>;
  return <section className="document-export-panel" aria-label="Document Export configuration">
    <p>{format === 'pdf' ? 'PDF is ready to read or print. GIFs appear as still images.' : format === 'html' ? 'Unzip the download and open index.html in your browser.' : 'Unzip the download to get editable Markdown and images.'}</p>
    <Field id={`${id}-source`} label="Version">
      <Select value={sourceValue} onValueChange={value => changeSource(String(value))} disabled={disabled || !review}>
        <SelectTrigger id={`${id}-source`}><SelectValue>{source?.kind === 'draft' ? 'Saved draft' : chosen ? publishedVersionLabel(chosen.publishedAt, chosen.id === publications[0]?.id) : 'Choose a version'}</SelectValue></SelectTrigger>
        <SelectContent>{publications.map(item => <SelectItem key={item.id} value={item.id}>{publishedVersionLabel(item.publishedAt, item.id === publications[0]?.id)}</SelectItem>)}{review?.canExportDraft && <SelectItem value="draft">Saved draft</SelectItem>}</SelectContent>
      </Select>
    </Field>
    {source?.kind === 'draft' && <p className="document-export-source-note">Includes saved changes only.</p>}


    <fieldset className="document-export-format-group" disabled={disabled}><legend>Format</legend>
      <div role="group" aria-label="Download format" className="document-export-formats">
        {(['pdf', 'html', 'markdown'] as const).map(value => <Button key={value} className="document-export-format-card [&_svg]:size-8" aria-label={value === 'pdf' ? 'PDF' : value === 'html' ? 'HTML' : 'Markdown'}
          disabled={disabled} variant={format === value ? 'default' : 'neutral'} aria-pressed={format === value}
          onClick={() => { if (format !== value) { changedConfiguration(); setFormat(value); } }}><DownloadFormatIcon format={value} /><strong>{value === 'pdf' ? 'PDF' : value === 'html' ? 'HTML' : 'Markdown'}</strong></Button>)}
      </div>
    </fieldset>
    {format === 'pdf' && <div className="document-export-preview-action">
      <IconButton ref={previewTrigger} label="Preview PDF" variant="neutral" disabled={disabled || view.reviewLoading || (!currentPdf && !canPrepare)} onClick={() => void prepare(true)}><PreviewActionIcon /></IconButton>
      <span aria-hidden="true">Preview PDF</span>
    </div>}
    <details className="document-export-settings"><summary>Options</summary>
      <div className="document-export-settings-body">
        {format === 'pdf' && <DocumentPdfOptions id={id} value={pdf} disabled={disabled} onChange={value => { changedConfiguration(); setPdf(value); }} />}
        <fieldset disabled={disabled} className="document-export-options"><legend>Include</legend>{(Object.keys(labels) as (keyof typeof labels)[]).map(key => <label key={key}><Checkbox disabled={disabled} checked={options[key]} onCheckedChange={checked => { changedConfiguration(); setOptions(value => ({ ...value, [key]: checked })); }} />{key === 'themeColors' && format === 'markdown' ? 'Theme colors for annotations' : labels[key]}</label>)}</fieldset>
        {review && <p className="document-export-source-note">Theme: {appearancePresets[review.publicationTheme].label}{format !== 'markdown' && ` · ${appearanceFontPairs[review.publicationFontPair].label}`}</p>}
        {outputName && <p className="document-export-filename">{outputName}</p>}
        <p className="document-export-source-note">Downloaded files stay available after access changes.</p>
      </div>
    </details>
    <p className="document-export-info"><span aria-hidden="true">ⓘ</span> Crop and Blur only change appearance. Use True Redaction to remove sensitive pixels from the image used here. Originals may remain in the Media Library and history.</p>
    {view.reviewLoading && <p role="status">Checking saved versions…</p>}
    {view.artifact && <p className="document-export-source-note document-export-artifact-info">{view.artifact.filename} · {formatFileSize(view.artifact.bytes.byteLength)}</p>}
    {props.active && (props.actionContainer ? createPortal(actions, props.actionContainer) : actions)}
    {preview && <DocumentPdfPreview key={preview.requestId} bytes={preview.bytes} checking={view.phase === 'checking-download' || view.reviewLoading}
      downloadError={view.error} downloadStatus={downloadStatus} onClose={() => setPreviewArtifact(null)} onDownload={() => void download()} returnFocus={() => previewTrigger.current} />}
  </section>;
}
