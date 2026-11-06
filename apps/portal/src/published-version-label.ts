/** Seconds distinguish versions published close together without exposing internal IDs. */
export function publishedVersionLabel(publishedAt: string, latest = false): string {
  const date = new Date(publishedAt).toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit',
  });
  return `${latest ? 'Latest · ' : ''}${date}`;
}
