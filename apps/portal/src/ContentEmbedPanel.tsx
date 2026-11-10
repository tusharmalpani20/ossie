import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  defaultDocumentEmbedConfig,
  documentEmbedSnippet,
  documentPreviewPath,
  demoPreviewPath,
  validateDocumentEmbedConfig,
  type DocumentEmbedChrome,
  type DocumentLink,
  type DemoLink,
  type DemoPublication,
  type DocumentPublication,
} from "@ossie/shared";
import { Copy, ExternalLink } from "lucide-react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Button } from "@ossie/ui/components/button";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import "./document-embed.css";

type ContentEmbedPanelCommonProps = {
  contentId: string;
  initialLinkId?: string;
  initialPublicationId?: string;
  publicBaseUrl: string | null;
  verified: boolean;
  readOnly: boolean;
  busy: boolean;
  active: boolean;
  onRefresh(): void;
};
export type ContentEmbedPanelProps = ContentEmbedPanelCommonProps & (
  | { contentKind: "document"; links: DocumentLink[]; publications: DocumentPublication[] }
  | { contentKind: "demo"; links: DemoLink[]; publications: DemoPublication[] }
);
type PreviewState = "loading" | "ready" | "unavailable" | "error" | "blocked";
function timestamp(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
function linkStatus(link: DocumentLink | DemoLink, now: number) {
  return link.revokedAt ? "Revoked" : link.expiresAt && Date.parse(link.expiresAt) <= now ? "Expired" : "Active at last refresh";
}

/** Configuration is browser-local; preview and Test always use authenticated read-only routes. */
export function ContentEmbedPanel(props: ContentEmbedPanelProps) {
  const contentLabel = props.contentKind === "document" ? "Document" : "Demo";
  const defaultTitle = `${contentLabel} guide`;
  const buildPreviewPath = props.contentKind === "document" ? documentPreviewPath : demoPreviewPath;
  const previewMessageType = props.contentKind === "document" ? "ossie-document-preview" : "ossie-demo-preview";
  const id = useId();
  const [chosenId, setChosenId] = useState(props.initialLinkId ?? "");
  // A collection entry must not silently embed a newer Link or another copy.
  // After initialization, an explicit choice stays independent across refreshes.
  const initialLink = props.initialLinkId ? props.links.find(link => link.id === props.initialLinkId)
    : props.initialPublicationId ? props.links.find(link => link.publicationId === props.initialPublicationId) : props.links[0];
  const chosen = chosenId ? props.links.find(link => link.id === chosenId) : initialLink;
  const publication = props.publications.find(p => p.id === chosen?.publicationId);
  const defaults = defaultDocumentEmbedConfig(defaultTitle);
  const [sizing, setSizing] = useState(defaults.sizing);
  const [width, setWidth] = useState(String(defaults.width));
  const [height, setHeight] = useState(String(defaults.height));
  const [title, setTitle] = useState(defaults.title);
  const titleEdited = useRef(false);
  const [chrome, setChrome] = useState<DocumentEmbedChrome>(defaults.chrome);
  const [previewState, setPreviewState] = useState<PreviewState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [now, setNow] = useState(Date.now());
  const [copy, setCopy] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [copying, setCopying] = useState(false);
  const [testError, setTestError] = useState("");
  const iframe = useRef<HTMLIFrameElement>(null);
  const snippetField = useRef<HTMLTextAreaElement>(null);
  const copySequence = useRef(0);
  const refreshReview = useRef(props.onRefresh);
  refreshReview.current = props.onRefresh;
  // Fixed candidates stay editable when switching back, but hidden dimensions
  // must never invalidate responsive code or keep its preview fixed-size.
  const effectiveWidth = sizing === "responsive" ? defaults.width : Number(width);
  const effectiveHeight = sizing === "responsive" ? defaults.height : Number(height);
  const config = validateDocumentEmbedConfig({ sizing, width: effectiveWidth, height: effectiveHeight, title, chrome });
  const widthError = sizing === "fixed" && (!/^\d+$/.test(width) || Number(width) < 320 || Number(width) > 4096) ? "Enter a whole number from 320 to 4096 pixels." : undefined;
  const heightError = sizing === "fixed" && (!/^\d+$/.test(height) || Number(height) < 240 || Number(height) > 4096) ? "Enter a whole number from 240 to 4096 pixels." : undefined;
  const titleError = !title.trim() || title.length > 255 || /[\u0000-\u001f\u007f-\u009f]/.test(title) ? "Enter a descriptive title of 1–255 characters without control characters." : undefined;
  const lastValidSizing = useRef({ sizing: defaults.sizing, width: defaults.width, height: defaults.height });
  if (!widthError && !heightError) lastValidSizing.current = { sizing, width: effectiveWidth, height: effectiveHeight };
  const previewSizing = lastValidSizing.current;
  const status = chosen ? linkStatus(chosen, now) : "";
  const activeLink = !!chosen && status === "Active at last refresh";
  const available = !!publication && activeLink && props.verified;
  const previewUrl = useMemo(() => chosen ? buildPreviewPath({ contentId: props.contentId, linkId: chosen.id }) + `?embed=1&chrome=${chrome}` : "", [props.contentKind, props.contentId, chosen?.id, chrome]);
  const previewKey = `${previewUrl}:${attempt}`;
  const snippet = useMemo(() => {
    if (!config || !chosen || !props.publicBaseUrl) return "";
    try { return documentEmbedSnippet(props.publicBaseUrl, chosen.path, config); } catch { return ""; }
  }, [config?.sizing, config?.width, config?.height, config?.title, config?.chrome, chosen, props.publicBaseUrl]);
  const canCopy = available && !!snippet && !widthError && !heightError && !titleError && !props.busy;
  const mixedContent = props.publicBaseUrl?.startsWith("http:") ?? false;

  useEffect(() => {
    setChosenId(props.initialLinkId ?? ""); setSizing("responsive"); setWidth("960"); setHeight("540");
    setTitle(defaultTitle); titleEdited.current = false; setChrome("current");
  }, [props.contentId, props.contentKind, props.initialLinkId, props.initialPublicationId]);
  // Freeze the initial choice: a refreshed list may insert a newer Link first.
  useEffect(() => {
    if (!chosenId && initialLink) setChosenId(initialLink.id);
  }, [chosenId, initialLink?.id]);
  useEffect(() => {
    if (publication && !titleEdited.current) setTitle(publication.title);
  }, [publication]);
  useEffect(() => {
    const update = () => { setOnline(navigator.onLine); setNow(Date.now()); };
    window.addEventListener("online", update); window.addEventListener("offline", update);
    const timer = window.setInterval(update, 1000);
    return () => { window.clearInterval(timer); window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  useEffect(() => {
    setCopy(""); setCopying(false); setTestError(""); copySequence.current++;
    return () => { copySequence.current++; };
  }, [snippet, props.active, props.contentId, available]);
  useEffect(() => {
    if (!props.active || !showPreview || !available || !chosen) return;
    setPreviewState("loading");
    let refreshedUnavailable = false;
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== iframe.current?.contentWindow) return;
      const data: unknown = event.data;
      if (!data || typeof data !== "object" || Array.isArray(data)) return;
      const value = data as Record<string, unknown>;
      if (Object.keys(value).length !== 4 || value.type !== previewMessageType || value.contentId !== props.contentId || value.linkId !== chosen.id || typeof value.state !== "string" || !["loading", "ready", "unavailable", "error"].includes(value.state)) return;
      setPreviewState(value.state as PreviewState);
      if (value.state !== "loading") window.clearTimeout(timer);
      // A viewer denial may reflect changed membership; refresh the parent authorization too.
      if (value.state === "unavailable" && !refreshedUnavailable) {
        refreshedUnavailable = true;
        refreshReview.current();
      }
    };
    // A missing handshake cannot distinguish blocked framing from a disconnected server.
    const timer = window.setTimeout(() => setPreviewState("blocked"), 15000);
    window.addEventListener("message", receive);
    return () => { window.clearTimeout(timer); window.removeEventListener("message", receive); };
  }, [previewKey, available, props.active, showPreview, props.contentId, previewMessageType]);
  async function copyCode() {
    if (!canCopy || copying) return;
    const sequence = ++copySequence.current;
    setCopying(true); setCopy("");
    try {
      await navigator.clipboard.writeText(snippet);
      if (sequence === copySequence.current) setCopy("Embed code copied.");
    } catch {
      if (sequence === copySequence.current) {
        setCopy("Clipboard access was denied. Select the code below and copy it manually.");
        setShowCode(true);
        requestAnimationFrame(() => { snippetField.current?.focus(); snippetField.current?.select(); });
      }
    } finally { if (sequence === copySequence.current) setCopying(false); }
  }
  function openTest() {
    if (!available || props.busy || !online) return;
    // Clear the opener immediately; this private viewer never exposes portal/editor controls.
    const test = window.open("about:blank", "_blank");
    if (!test) { setTestError("The browser blocked the Test window. Allow popups for this portal and try again."); return; }
    test.opener = null;
    test.location.replace(new URL(previewUrl, window.location.origin).href);
    setTestError("");
  }

  if (!props.links.length && !props.verified) return <section className="document-embed-panel document-share-notice"><h2>Couldn’t load links</h2><p>Refresh to try again.</p><Button variant="neutral" onClick={props.onRefresh} disabled={props.busy}>Refresh Links</Button></section>;
  if (!props.links.length) return <section className="document-embed-panel document-share-notice"><h2>No links yet</h2><p>{props.publications.length ? "Create a link in the Link tab to embed it here." : `Publish this ${contentLabel} and create a link first.`}</p></section>;
  return <section className="document-embed-panel" aria-label={`${contentLabel} Embed configuration`}>
    <Field id={`${id}-link`} label="Link">
      <Select value={chosen?.id ?? ""} onValueChange={value => setChosenId(String(value))} disabled={props.busy}>
        <SelectTrigger id={`${id}-link`}><SelectValue>{chosen ? `${chosen.name}${activeLink ? '' : ` · ${status}`}` : 'Choose a link'}</SelectValue></SelectTrigger>
        <SelectContent>{props.links.map(link => <SelectItem key={link.id} value={link.id}>{link.name}{linkStatus(link, now) === 'Active at last refresh' ? '' : ` · ${linkStatus(link, now)}`}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
    {publication && <p className="document-embed-note">Published {timestamp(publication.publishedAt)}{chosen?.expiresAt ? ` · Expires ${timestamp(chosen.expiresAt)}` : ''}</p>}
    {props.readOnly && <p className="document-embed-note">Link settings are read-only. You can still copy embed code.</p>}
    {!props.verified && <div className="document-share-notice"><p>Refresh links to check availability.</p><Button variant="neutral" onClick={props.onRefresh} disabled={props.busy}>Refresh Links</Button></div>}
    <div className="document-embed-preview-heading">
      <p className="document-embed-note">Copy the code and paste it into your website.</p>
      <div className="document-embed-actions">
        <IconButton label="Open preview in new tab" variant="neutral" onClick={openTest} disabled={!available || props.busy || !online}><ExternalLink aria-hidden="true" /></IconButton>
        <IconButton label={copying ? "Copying embed code…" : "Copy embed code"} onClick={copyCode} disabled={!canCopy || copying}><Copy aria-hidden="true" /></IconButton>
      </div>
    </div>
    {copy && <p role="status" className="document-share-copy">{copy}</p>}
    {testError && <p role="alert" className="document-share-notice">{testError}</p>}
    <details className="document-embed-options">
      <summary>Customize embed{titleError || widthError || heightError ? " · Check settings" : ""}</summary>
      <div className="document-embed-option-fields">
        <fieldset className="document-embed-sizing" disabled={props.busy}>
          <legend>Size</legend>
          <RadioGroup value={sizing} onValueChange={value => setSizing(value as "responsive" | "fixed")} className="document-embed-radios">
            <label><RadioGroupItem value="responsive" /> Responsive width</label><label><RadioGroupItem value="fixed" /> Fixed size</label>
          </RadioGroup>
        </fieldset>
        {sizing === "fixed" && <div className="document-embed-dimensions">
          <Field id={`${id}-width`} label="Width (px)" error={widthError}>
            <Input id={`${id}-width`} value={width} disabled={props.busy} inputMode="numeric" onChange={event => setWidth(event.target.value)} aria-invalid={!!widthError} aria-describedby={fieldDescription(`${id}-width`, undefined, widthError)} />
          </Field>
          <Field id={`${id}-height`} label="Height (px)" error={heightError}>
            <Input id={`${id}-height`} value={height} disabled={props.busy} inputMode="numeric" onChange={event => setHeight(event.target.value)} aria-invalid={!!heightError} aria-describedby={fieldDescription(`${id}-height`, undefined, heightError)} />
          </Field>
        </div>}

        <Field id={`${id}-title`} label="Accessible title" help="Describes the embed to screen readers." error={titleError}>
          <Input id={`${id}-title`} value={title} disabled={props.busy} maxLength={255} onChange={event => { titleEdited.current = true; setTitle(event.target.value); }} aria-invalid={!!titleError} aria-describedby={fieldDescription(`${id}-title`, "help", titleError)} />
        </Field>
        <Field id={`${id}-chrome`} label="Controls" help={`The ${contentLabel.toLowerCase()} keeps its publication theme.`}>
          <Select value={chrome} onValueChange={value => setChrome(value as DocumentEmbedChrome)} disabled={props.busy}>
            <SelectTrigger id={`${id}-chrome`} aria-describedby={`${id}-chrome-help`}><SelectValue>{chrome === 'current' ? `Match ${contentLabel.toLowerCase()}` : chrome === 'light' ? 'Light' : 'Dark'}</SelectValue></SelectTrigger>
            <SelectContent><SelectItem value="current">Match {contentLabel.toLowerCase()}</SelectItem><SelectItem value="light">Light</SelectItem><SelectItem value="dark">Dark</SelectItem></SelectContent>
          </Select>
        </Field>
      </div>
    </details>
    <details className="document-embed-source" open={showCode} onToggle={event => setShowCode(event.currentTarget.open)}>
      <summary>Show embed code</summary>
      <Field id={`${id}-code`} label="Embed code">
        <Textarea ref={snippetField} id={`${id}-code`} className="document-embed-code" readOnly value={snippet} placeholder="Check the settings to generate embed code." />
      </Field>
    </details>
    <details className="document-embed-source" open={showPreview} onToggle={event => setShowPreview(event.currentTarget.open)}>
      <summary>Show preview</summary>
      <div className="document-embed-preview">
        <p className="document-embed-note">Private preview · Views aren’t counted.</p>
        {props.active && showPreview && available ? <div className="document-embed-preview-viewport"><iframe key={previewKey} ref={iframe} src={previewUrl} title={`Private preview: ${publication?.title ?? defaultTitle}`} referrerPolicy="no-referrer" className="document-embed-frame" style={previewSizing.sizing === "fixed" ? { width: previewSizing.width, height: previewSizing.height } : { width: "100%", height: "auto", aspectRatio: "16 / 9", minHeight: 240 }} /></div> : <div className="document-embed-placeholder"><p>{!online ? "You’re offline. Reconnect to load the preview." : !activeLink ? "This link has expired or been revoked." : "Refresh links to load the preview."}</p></div>}
        {!online && <p role="status">You’re offline. Reconnect to check availability.</p>}
        {props.active && showPreview && available && online && previewState !== "ready" && <div role="status" className="document-embed-preview-status">
          <p>{previewState === "loading" ? "Loading preview…" : previewState === "unavailable" ? "Preview unavailable. Refresh links to check access." : previewState === "error" ? "Couldn’t load the preview. Check your connection and retry." : "Preview didn’t respond. Your connection or site settings may be blocking it."}</p>
          {previewState !== "loading" && <Button variant="neutral" onClick={() => { setAttempt(value => value + 1); props.onRefresh(); }} disabled={props.busy}>Retry preview</Button>}
        </div>}
      </div>
    </details>
    <p className="document-embed-note">The embed stops working if this link expires or is revoked.</p>
    {mixedContent && <p className="document-embed-note">HTTP embeds may be blocked on HTTPS websites.</p>}
  </section>;
}
