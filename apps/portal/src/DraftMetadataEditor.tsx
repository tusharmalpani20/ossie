import { useEffect, useId, useRef } from "react";
import { Button } from "@ossie/ui/components/button";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import type { DraftMetadataReview } from "./draft-metadata-actions";
import { sameMetadataReview, type useDraftMetadata } from "./useDraftMetadata";
import "./draft-metadata.css";

export function DraftMetadataEditor({ saved, metadata, disabled, focusInitially = false }: {
  saved: DraftMetadataReview | null; metadata: ReturnType<typeof useDraftMetadata>; disabled: boolean; focusInitially?: boolean;
}) {
  const id = useId(), language = useRef<HTMLInputElement>(null), tags = useRef<HTMLTextAreaElement>(null);
  const proposal = metadata.proposal;
  // Reopening a retained proposal focuses its field once, without moving focus
  // back to Language when the author subsequently types in Tags.
  useEffect(() => {
    if (focusInitially && metadata.isCurrentScope() && !language.current?.disabled) language.current?.focus();
  }, []);
  // Room/access loss must not leave private labels visible in this independent panel.
  if (!saved) return <section className="draft-metadata-editor workspace-card"><h2>Document metadata</h2><p>Metadata is unavailable until the authorized Draft is ready.</p></section>;
  const stale = !!proposal && !sameMetadataReview(proposal.review, saved);
  const generationChanged = !!proposal && proposal.review.generation !== saved.generation;
  const roomChanged = !!proposal && proposal.review.roomIdentity !== saved.roomIdentity;
  const retired = generationChanged || roomChanged;
  function focusCurrent(element: HTMLInputElement | HTMLTextAreaElement | null) {
    if (metadata.isCurrentScope() && element?.isConnected && !element.disabled) element.focus();
  }
  function discard() {
    if (!metadata.isCurrentScope()) return;
    metadata.discard(); focusCurrent(language.current);
  }
  const locale = proposal?.locale ?? saved.value.locale, tagsText = proposal?.tagsText ?? saved.value.tags.join("\n");
  const localeError = proposal?.errors.locale, tagsError = proposal?.errors.tagsText;
  const localeHelp = "Content language, such as en or hi-IN. Use a canonical BCP47 language tag. This does not translate content.";
  const tagsHelp = "One literal tag per line. Maximum 20 distinct tags, 80 characters each. Leave empty for no tags; no blank lines or surrounding spaces.";
  return <form className="draft-metadata-editor workspace-card" noValidate onSubmit={event => {
    event.preventDefault();
    if (disabled || stale || !proposal || !metadata.isCurrentScope()) return;
    if (!metadata.apply()) requestAnimationFrame(() => {
      if (!metadata.isCurrentScope()) return;
      const invalid = language.current?.getAttribute("aria-invalid") === "true" ? language.current :
        tags.current?.getAttribute("aria-invalid") === "true" ? tags.current : language.current;
      focusCurrent(invalid);
    });
  }}>
    <h2>Document metadata</h2>
    <p>{proposal ? "Unapplied metadata · Not saved" : "Language and tags in the current Draft"}</p>
    {proposal && <div className="draft-metadata-current" role="status">
      <strong>{generationChanged ? "Draft generation changed" : roomChanged ? "Draft room changed" : stale ? "Current metadata changed" : "Current Draft metadata"}</strong>
      <p>Your proposal remains below. {retired ? "Discard it and reopen the current Draft before applying metadata." : stale ? "Review these current values before replacing them with your proposal." : "Apply replaces these values with your local proposal."}</p>
      <dl><dt>Current language</dt><dd>{saved.value.locale}</dd><dt>Current tags</dt><dd>{saved.value.tags.length ? <ul>{saved.value.tags.map(tag => <li key={tag}>{tag}</li>)}</ul> : "No tags"}</dd></dl>
      {stale && !retired && <Button type="button" variant="neutral" disabled={disabled} onClick={metadata.reviewCurrent}>Review current metadata</Button>}
      <Button type="button" variant="neutral" onClick={discard}>Use current values</Button>
    </div>}
    {localeError && tagsError && <div className="error-banner draft-metadata-errors" role="alert">
      <strong>Check 2 fields before applying metadata.</strong>
      <ul>
        <li><a href={`#${id}-locale`} onClick={event => { event.preventDefault(); focusCurrent(language.current); }}>Language: {localeError}</a></li>
        <li><a href={`#${id}-tags`} onClick={event => { event.preventDefault(); focusCurrent(tags.current); }}>Tags: {tagsError}</a></li>
      </ul>
    </div>}
    <div className="draft-metadata-fields">
      <Field id={`${id}-locale`} label="Language" help={localeHelp} error={localeError}>
        <Input ref={language} id={`${id}-locale`} value={locale} disabled={disabled || retired} autoComplete="off" spellCheck={false}
          aria-invalid={!!localeError} aria-describedby={fieldDescription(`${id}-locale`, localeHelp, localeError)}
          onChange={event => metadata.change("locale", event.target.value)} />
      </Field>
      <Field id={`${id}-tags`} label="Tags" help={tagsHelp} error={tagsError}>
        <Textarea ref={tags} id={`${id}-tags`} value={tagsText} rows={4} disabled={disabled || retired}
          aria-invalid={!!tagsError} aria-describedby={fieldDescription(`${id}-tags`, tagsHelp, tagsError)}
          onChange={event => metadata.change("tagsText", event.target.value)} />
      </Field>
    </div>
    {proposal?.notice && <p className="error-banner" role="status">{proposal.notice}</p>}
    <div className="draft-metadata-actions">
      <Button type="submit" disabled={disabled || stale || !proposal}>Apply metadata</Button>
      {proposal && <Button type="button" variant="neutral" onClick={discard}>Discard metadata proposal</Button>}
    </div>
    {disabled && <p className="content-note">Wait until the Draft is connected and saved and other actions are complete.</p>}
  </form>;
}
