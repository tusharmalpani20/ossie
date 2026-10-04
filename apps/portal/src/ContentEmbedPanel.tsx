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
  return new Date(value).toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC";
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
  const [copying, setCopying] = useState(false);
  const [testError, setTestError] = useState("");
  const iframe = useRef<HTMLIFrameElement>(null);
  const snippetField = useRef<HTMLTextAreaElement>(null);
  const copySequence = useRef(0);
  const refreshReview = useRef(props.onRefresh);
  refreshReview.current = props.onRefresh;
  const config = validateDocumentEmbedConfig({ sizing, width: Number(width), height: Number(height), title, chrome });
  const widthError = !/^\d+$/.test(width) || Number(width) < 320 || Number(width) > 4096 ? "Enter a whole number from 320 to 4096 pixels." : undefined;
  const heightError = !/^\d+$/.test(height) || Number(height) < 240 || Number(height) > 4096 ? "Enter a whole number from 240 to 4096 pixels." : undefined;
  const titleError = !title.trim() || title.length > 255 || /[\u0000-\u001f\u007f-\u009f]/.test(title) ? "Enter a descriptive title of 1–255 characters without control characters." : undefined;
  const lastValidSizing = useRef({ sizing: defaults.sizing, width: defaults.width, height: defaults.height });
  if (!widthError && !heightError) lastValidSizing.current = { sizing, width: Number(width), height: Number(height) };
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
    if (!props.active || !available || !chosen) return;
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
  }, [previewKey, available, props.active, props.contentId, previewMessageType]);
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
        snippetField.current?.focus(); snippetField.current?.select();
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

  if (!props.links.length && !props.verified) return <section className="document-embed-panel document-share-notice"><h2>Link review is not verified</h2><p>Wait for the current Link review, or refresh to retry. Embed configuration will become available after the review is confirmed.</p><Button variant="neutral" onClick={props.onRefresh} disabled={props.busy}>Refresh Links</Button></section>;
  if (!props.links.length) return <section className="document-embed-panel document-share-notice"><h2>No Link to embed yet</h2><p>{props.publications.length ? "Create a public Link in the Link tab, then choose it here. Each embed serves that Link’s recorded Publication." : `Publish this ${contentLabel} and create a public Link before configuring an embed.`}</p></section>;
  return <section className="document-embed-panel" aria-label={`${contentLabel} Embed configuration`}>
    <Field id={`${id}-link`} label="Choose Link">
      <Select value={chosen?.id ?? ""} onValueChange={value => setChosenId(String(value))} disabled={props.busy}>
        <SelectTrigger id={`${id}-link`}><SelectValue>{chosen ? `${chosen.name} · ${status}` : 'Choose Link'}</SelectValue></SelectTrigger>
        <SelectContent>{props.links.map(link => <SelectItem key={link.id} value={link.id}>{link.name} · {linkStatus(link, now)}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
    <div className="document-share-publication">
      <h2>Embed “{chosen?.name}”</h2>
      <p>{publication ? `${publication.title} · Published ${timestamp(publication.publishedAt)}` : "The recorded Publication is unavailable."}</p>
      <p>{status} · {chosen?.expiresAt ? `Expires ${timestamp(chosen.expiresAt)}` : "No expiry"}</p>
      <p>Uses the current publication theme. Draft edits do not change this copy.</p>
    </div>
    {props.readOnly && <p className="document-share-notice">You can configure and copy embeds. Link changes require a Project Owner or Organization Admin.</p>}
    {!props.verified && <div className="document-share-notice"><p>Refresh the Link review before copying or testing this embed.</p><Button variant="neutral" onClick={props.onRefresh} disabled={props.busy}>Refresh Links</Button></div>}
    <fieldset className="document-embed-sizing" disabled={props.busy}>
      <legend>Inline size</legend>
      <RadioGroup value={sizing} onValueChange={value => setSizing(value as "responsive" | "fixed")} className="document-embed-radios">
        <label><RadioGroupItem value="responsive" /> Responsive width</label><label><RadioGroupItem value="fixed" /> Fixed size</label>
      </RadioGroup>
    </fieldset>
    <div className="document-embed-preview">
      <h3>Preview on your page</h3>
      <p>Authenticated preview and Test views do not add public views.</p>
      {props.active && available ? <div className="document-embed-preview-viewport"><iframe key={previewKey} ref={iframe} src={previewUrl} title={`Private preview: ${publication?.title ?? defaultTitle}`} referrerPolicy="no-referrer" className="document-embed-frame" style={previewSizing.sizing === "fixed" ? { width: previewSizing.width, height: previewSizing.height } : { width: "100%", height: "auto", aspectRatio: "16 / 9", minHeight: 240 }} /></div> : <div className="document-embed-placeholder"><p>{!online ? "You are offline. Reconnect to load the preview." : !activeLink ? "This Link is revoked or expired. Its embeds are unavailable." : "Refresh Links to verify the preview."}</p></div>}
      {!online && <p role="status">You are offline. The last confirmed preview may remain visible; reconnect to check current availability.</p>}
      {props.active && available && online && previewState !== "ready" && <div role="status" className="document-embed-preview-status">
        <p>{previewState === "loading" ? "Loading the authenticated preview…" : previewState === "unavailable" ? "The preview is unavailable. Link expiry, revocation or changed access may prevent reading it." : previewState === "error" ? "The preview could not be refreshed. Check your connection and retry." : "The preview has not responded. Framing restrictions or a connection failure may prevent it from loading; this does not confirm Link revocation."}</p>
        {previewState !== "loading" && <Button variant="neutral" onClick={() => { setAttempt(value => value + 1); props.onRefresh(); }} disabled={props.busy}>Retry preview</Button>}
      </div>}
    </div>
    {(widthError || heightError) && sizing === "responsive" && <p role="alert" className="document-share-notice">The saved fixed dimensions need correction. Choose Fixed size and repair the marked fields before copying code. The preview keeps its last valid size.</p>}
    <div className="document-embed-dimensions">
      <Field id={`${id}-width`} label="Width" error={widthError}>
        <Input id={`${id}-width`} value={sizing === "responsive" ? "100%" : width} readOnly={sizing === "responsive"} disabled={props.busy} inputMode="numeric" onChange={event => setWidth(event.target.value)} aria-invalid={!!widthError} aria-describedby={fieldDescription(`${id}-width`, undefined, widthError)} />
      </Field>
      <Field id={`${id}-height`} label="Height" error={heightError}>
        <Input id={`${id}-height`} value={sizing === "responsive" ? "Auto · 16:9" : height} readOnly={sizing === "responsive"} disabled={props.busy} inputMode="numeric" onChange={event => setHeight(event.target.value)} aria-invalid={!!heightError} aria-describedby={fieldDescription(`${id}-height`, undefined, heightError)} />
      </Field>
    </div>
    <p>{sizing === "responsive" ? "Responsive width uses a 16:9 aspect ratio and a minimum height of 240 pixels." : "Fixed sizes use pixels. A fixed width can overflow a narrow host page."}</p>
    <Field id={`${id}-title`} label="Iframe title" help={`Describe the ${contentLabel} for people using a screen reader.`} error={titleError}>
      <Input id={`${id}-title`} value={title} disabled={props.busy} maxLength={255} onChange={event => { titleEdited.current = true; setTitle(event.target.value); }} aria-invalid={!!titleError} aria-describedby={fieldDescription(`${id}-title`, "help", titleError)} />
    </Field>
    <Field id={`${id}-chrome`} label="Viewer chrome" help="Changes viewer controls only. The current publication theme and fonts stay in use.">
      <Select value={chrome} onValueChange={value => setChrome(value as DocumentEmbedChrome)} disabled={props.busy}>
        <SelectTrigger id={`${id}-chrome`} aria-describedby={`${id}-chrome-help`}><SelectValue>{chrome === 'current' ? 'Current theme' : chrome === 'light' ? 'Light controls' : 'Dark controls'}</SelectValue></SelectTrigger>
        <SelectContent><SelectItem value="current">Current theme</SelectItem><SelectItem value="light">Light controls</SelectItem><SelectItem value="dark">Dark controls</SelectItem></SelectContent>
      </Select>
    </Field>
    <Field id={`${id}-code`} label="Embed code" help="This public embed follows the chosen Link’s expiry and revocation.">
      <Textarea ref={snippetField} id={`${id}-code`} className="document-embed-code" readOnly value={snippet} aria-describedby={`${id}-code-help`} placeholder="Correct the configuration to generate embed code." />
    </Field>
    {mixedContent && <p className="document-share-notice">This instance’s public URL uses HTTP. An HTTPS host may block it as mixed content; use an HTTPS public base URL for those sites.</p>}
    {copy && <p role="status" className="document-share-copy">{copy}</p>}
    {testError && <p role="alert" className="document-share-notice">{testError}</p>}
    <div className="document-embed-actions"><Button variant="neutral" onClick={openTest} disabled={!available || props.busy || !online}>Open private Test view</Button><Button onClick={copyCode} disabled={!canCopy || copying}>{copying ? "Copying…" : "Copy embed code"}</Button></div>
    <p>A host page cannot grant Link access. Revoking or expiring this Link also stops its public embeds.</p>
  </section>;
}
