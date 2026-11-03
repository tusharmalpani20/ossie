import { useEffect, useRef, useState, type RefObject } from "react";
import { validateDocumentMetadata } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";

/** Typing stays in the metadata proposal; Enter prepares the next blank entry. */
export function DraftTags({ id, value, disabled, pending, error, inputRef, onChange }: {
  id: string; value: string; disabled: boolean; pending: boolean; error?: string;
  inputRef: RefObject<HTMLInputElement | null>; onChange(value: string): void;
}) {
  const [adding, setAdding] = useState(false), [localError, setLocalError] = useState("");
  const before = useRef(value);
  const tags = value === "" ? [] : value.split("\n");
  const shown = adding ? tags.slice(0, -1) : tags;
  const candidate = adding ? tags.at(-1) ?? "" : "";
  useEffect(() => { if (!pending) { setAdding(false); setLocalError(""); } }, [pending]);
  function finish() {
    if (!adding || !candidate) return;
    try {
      validateDocumentMetadata({ locale: "en", tags });
      setAdding(false); setLocalError("");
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
            requestAnimationFrame(() => inputRef.current?.focus());
          }}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </Button>
      </li>)}
    </ul>}
    <Input ref={inputRef} id={id} aria-label="New tag" placeholder="+ Add tag" value={candidate}
      disabled={disabled || !adding && tags.length >= 20} maxLength={80} autoComplete="off"
      aria-invalid={!!error || !!localError} aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}${localError ? ` ${id}-entry-error` : ""}`}
      onChange={event => {
        if (!adding) { before.current = value; setAdding(true); }
        setLocalError("");
        if (event.target.value === "") { setAdding(false); onChange(shown.join("\n")); }
        else onChange([...shown, event.target.value].join("\n"));
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); finish(); }
        if (event.key === "Escape" && adding) {
          event.preventDefault(); event.stopPropagation(); onChange(before.current); setAdding(false); setLocalError("");
        }
      }} />
    {localError && <p id={`${id}-entry-error`} className="field-error" role="alert">{localError}</p>}
  </div>;
}
