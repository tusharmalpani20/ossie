import type { ChangeEvent } from "react";
import type { DraftLabelPath } from "@ossie/shared";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { labelKey } from "./useDraftCollaboration";
import type { Field } from "./draft-editor-fields";

export function DraftLabelFields({ fields, proposals, errors, disabled, getValue, focus, edit, inlineDraft = false }: {
  inlineDraft?: boolean;
  fields: Field[];
  proposals: Record<string, string>;
  errors: Record<string, string>;
  disabled: boolean;
  getValue: (path: DraftLabelPath) => string | null;
  focus: (path: DraftLabelPath | null) => void;
  edit: (field: Field, value: string) => void;
}) {
  return fields.map(field => {
    const key = labelKey(field.path), id = `draft-label-${key.replaceAll(":", "-")}`;
    const value = proposals[key] ?? getValue(field.path) ?? field.value;
    const attributes = {
      disabled, id, value, maxLength: field.maximum,
      placeholder: inlineDraft ? field.path.field === "title" ? "Untitled Document" : "Add a summary (optional)" : undefined,
      "aria-invalid": !!errors[key] || value.length > field.maximum || (!field.optional && !value.trim()),
      "aria-describedby": `${id}-help${errors[key] ? ` ${id}-error` : ""}`,
      onFocus: () => focus(field.path), onBlur: () => focus(null),
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => edit(field, event.target.value),
    };
    return <div className="draft-label-field" key={key}>
      <label htmlFor={id}>{field.label}{field.optional ? " (optional)" : ""}</label>
      {field.path.field !== "title" ? <Textarea {...attributes} />
        : !inlineDraft ? <Input {...attributes} />
        : <Textarea {...attributes} className="document-title-field" rows={1}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              document.getElementById("draft-label-draft--summary")?.focus();
            }
          }}
          onChange={event => edit(field, event.target.value.replace(/[\r\n]+/g, " "))} />}
      <small id={`${id}-help`}>{value.length}/{field.maximum} characters. Changes save automatically.</small>
      {errors[key] && <p id={`${id}-error`} className="field-error" role="alert">{errors[key]}</p>}
    </div>;
  });
}
