import { useEffect, useRef, useState, type RefObject } from "react";
import { validateDocumentMetadata } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";

/** Tags stay in the existing local metadata proposal until its explicit Save. */
export function DraftTags({ id, value, disabled, pending, error, inputRef, onChange }: {
  id: string; value: string; disabled: boolean; pending: boolean; error?: string;
  inputRef: RefObject<HTMLInputElement | null>; onChange(value: string): void;
}) {
  const [adding, setAdding] = useState(false), [localError, setLocalError] = useState("");
  const before = useRef(value), addButton = useRef<HTMLButtonElement>(null);
  const tags = value === "" ? [] : value.split("\n");
  const shown = adding ? tags.slice(0, -1) : tags;
  const candidate = adding ? tags.at(-1) ?? "" : "";
  useEffect(() => { if (!pending) { setAdding(false); setLocalError(""); } }, [pending]);
  function begin() {
    if (disabled || tags.length >= 20) return;
    before.current = value; setAdding(true); setLocalError("");
    onChange(value ? `${value}\n` : "");
    requestAnimationFrame(() => inputRef.current?.focus());
  }
  function finish() {
    try {
      validateDocumentMetadata({ locale: "en", tags });
      if (!candidate) throw Error();
      setAdding(false); setLocalError(""); requestAnimationFrame(() => addButton.current?.focus());
    } catch { setLocalError("Use a unique tag of 1–80 characters, without surrounding spaces."); }
  }
  return <div className="draft-tags">
    {shown.length > 0 && <ul className="draft-tag-chips" aria-label="Tags">
      {shown.map((tag, index) => <li key={`${index}:${tag}`}>
        <span>{tag || "Empty tag"}</span>
        <Button type="button" variant="neutral" disabled={disabled} aria-label={`Remove tag: ${tag || "Empty tag"}`}
          onClick={() => {
            setLocalError("");
            // Cancelling a new entry must not undo an explicit chip removal.
            if (adding) before.current = before.current.split("\n").filter((_tag, i) => i !== index).join("\n");
            onChange(tags.filter((_tag, i) => i !== index).join("\n"));
            requestAnimationFrame(() => (adding ? inputRef.current : addButton.current)?.focus());
          }}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </Button>
      </li>)}
    </ul>}
    {adding ? <div className="draft-tag-entry">
      <Input ref={inputRef} id={id} aria-label="New tag" value={candidate} disabled={disabled} maxLength={80}
        autoComplete="off" aria-invalid={!!error || !!localError} aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}${localError ? ` ${id}-entry-error` : ""}`}
        onChange={event => { setLocalError(""); onChange([...shown, event.target.value].join("\n")); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); finish(); }
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onChange(before.current); setAdding(false); setLocalError(""); requestAnimationFrame(() => addButton.current?.focus()); }
        }} />
      <Button type="button" variant="neutral" disabled={disabled} onClick={finish}>Add</Button>
    </div> : null}
    <Button ref={addButton} id={adding ? undefined : id} type="button" variant="neutral" aria-label="Add tag" aria-invalid={!!error} aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`} disabled={disabled || adding || tags.length >= 20} onClick={begin}>+ Add tag</Button>
    {localError && <p id={`${id}-entry-error`} className="field-error" role="alert">{localError}</p>}
  </div>;
}
