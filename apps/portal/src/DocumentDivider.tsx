import "./document-divider.css";

/** A Divider is a semantic separator, not an editable content field. */
export function DocumentDivider() {
  return <hr className="document-divider" aria-label="Divider" />;
}
