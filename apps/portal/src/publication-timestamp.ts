/** Strict Publication timestamps retain milliseconds so nearby immutable copies remain distinguishable. */
export function publicationTimestamp(value: string): string {
  return value.replace('T', ' ').replace(/Z$/, ' UTC');
}
