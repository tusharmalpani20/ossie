/** A standalone Header has one fixed semantic level in every saved view. */
export function DocumentHeader({ title }: { title: string }) {
  return <h2 className="document-header-preview">{title}</h2>;
}
