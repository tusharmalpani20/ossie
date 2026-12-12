import { useState, type ChangeEvent } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ListPlus } from "lucide-react";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { MarkdownTextField } from "./MarkdownTextField";
import type { Field } from "./draft-editor-fields";
import { labelKey, type useDraftCollaboration } from "./useDraftCollaboration";

/** The same native label binding has one mounted owner, on the canvas or in settings. */
export function DemoDraftLabelFields({ fields, proposals, errors, collaboration, disabled, onEdit, compact = false, inlineGuide = false, cardTitle = false }: {
  fields: Field[];
  proposals: Record<string, string>;
  errors: Record<string, string>;
  collaboration: Pick<ReturnType<typeof useDraftCollaboration>, "getLabelValue" | "focus" | "connected" | "synced">;
  disabled: boolean;
  onEdit(field: Field, value: string): void;
  compact?: boolean;
  inlineGuide?: boolean;
  cardTitle?: boolean;
}) {
  const [expandedBody, setExpandedBody] = useState<string | null>(null);
  return fields.map(field => {
    const key = labelKey(field.path), id = `demo-label-${key.replaceAll(":", "-")}`;
    const nativeValue = collaboration.getLabelValue(field.path);
    const preparingBody = field.path.type === "guide" && field.path.field === "body" && nativeValue === null;
    const value = proposals[key] ?? nativeValue ?? field.value;
    const noteName = field.path.type === "text-note";
    const attributes = { id, value, maxLength: noteName ? field.maximum * 2 : field.maximum, disabled: disabled || preparingBody,
      "aria-invalid": !!errors[key] || (!field.optional && !value.trim()), "aria-describedby": `${id}-help${errors[key] ? ` ${id}-error` : ""}`,
      onFocus: () => collaboration.focus(field.path), onBlur: () => collaboration.focus(null),
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onEdit(field, event.target.value) };
    if (inlineGuide && field.path.type === "guide" && field.path.field === "body" && !value && expandedBody !== key && !errors[key]) {
      return <IconButton key={key} density="compact" variant="neutral" className="demo-guide-add-description"
        label="Add description" disabled={attributes.disabled} onClick={() => setExpandedBody(key)}><ListPlus /></IconButton>;
    }
    return <div className={`draft-label-field${compact ? ' demo-settings-field' : ''}`} key={key}><label htmlFor={id}>{compact ? field.path.field === 'title' ? 'Title' : 'Description' : field.label}{field.optional ? " (optional)" : ""}</label>
      {field.path.type === "guide" && field.path.field === "body"
        ? <MarkdownTextField {...attributes} inline={inlineGuide} initiallyEditing={inlineGuide && expandedBody === key} onValueChange={value => onEdit(field,value)} />
        : cardTitle ? <Textarea {...attributes} rows={1}
          onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); }}
          onChange={event => onEdit(field, event.target.value.replace(/[\r\n]+/g, " "))} />
        : inlineGuide ? <Textarea {...attributes} className="demo-guide-inline-title" rows={1} placeholder="Instruction" />
        : field.path.field === "title" ? <Input {...attributes} /> : <Textarea {...attributes} />}
      <small id={`${id}-help`} className={!errors[key] && collaboration.connected && collaboration.synced ? 'sr-only' : undefined}>{preparingBody ? "Waiting for the body editor to connect…" : `${(noteName ? Array.from(value).length : value.length).toLocaleString("en")}/${field.maximum.toLocaleString("en")} characters. ${errors[key] ? "Local text; not saved. Your text is retained for correction." : !collaboration.connected || !collaboration.synced ? "Local text; save not confirmed. Keep this editor open while reconnecting." : "Changes save automatically."}`}
        {field.path.type === "guide" && field.path.field === "body" && " Markdown supported."}</small>
      {errors[key] && <p className="form-error" role="alert" id={`${id}-error`}>{errors[key]}</p>}</div>;
  });
}
