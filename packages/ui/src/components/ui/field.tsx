import type { ReactNode } from "react";

/** Shared label/help/error anatomy; the control uses the same id and describedBy. */
export function Field({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="ossie-field">
      <label htmlFor={id}>{label}</label>
      {help && (
        <p id={`${id}-help`} className="field-help">
          {help}
        </p>
      )}
      {children}
      {error && (
        <p id={`${id}-error`} className="field-error">
          Error: {error}
        </p>
      )}
    </div>
  );
}
export function fieldDescription(id: string, help?: string, error?: string) {
  return (
    [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") ||
    undefined
  );
}
