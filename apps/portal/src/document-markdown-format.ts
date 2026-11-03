export type MarkdownFormat = 'paragraph' | 'heading1' | 'heading2' | 'heading3' | 'bold' | 'italic' | 'bullets' | 'numbers' | 'link' | 'code' | 'table';
/** Source offsets are local editor positions; Yjs maps the resulting native transaction. */
export function formatMarkdown(source: string, from: number, to: number, format: MarkdownFormat) {
  from = Math.max(0, Math.min(source.length, from));
  to = Math.max(from, Math.min(source.length, to));
  const selected = source.slice(from, to);
  if (format === 'bold' || format === 'italic' || format === 'code') {
    const marker = format === 'bold' ? '**' : format === 'italic' ? '*' : '`';
    if (selected && source.slice(Math.max(0, from - marker.length), from) === marker && source.slice(to, to + marker.length) === marker) {
      return { from: from - marker.length, to: to + marker.length, text: selected, selectFrom: from - marker.length, selectTo: to - marker.length };
    }
    const text = selected || (format === 'code' ? 'code' : 'text');
    return { from, to, text: marker + text + marker, selectFrom: from + marker.length, selectTo: from + marker.length + text.length };
  }
  if (format === 'link') {
    const label = selected || 'link text', href = 'https://example.com';
    return { from, to, text: `[${label}](${href})`, selectFrom: from + label.length + 3, selectTo: from + label.length + 3 + href.length };
  }
  if (format === 'table') {
    const text = '\n\n| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |\n\n';
    return { from, to, text, selectFrom: from + 4, selectTo: from + 12 };
  }
  const start = from === 0 ? 0 : source.lastIndexOf('\n', from - 1) + 1;
  // A selection ending at the next line's start does not select that line.
  const last = to > from && source[to - 1] === '\n' ? to - 1 : to;
  const nextBreak = source.indexOf('\n', last), end = nextBreak < 0 ? source.length : nextBreak;
  const lines = source.slice(start, end).split('\n');
  const prefix = format === 'heading1' ? '# ' : format === 'heading2' ? '## ' : format === 'heading3' ? '### ' : '';
  const text = lines.map((line, i) => {
    const bare = line.replace(/^(?:#{1,6}\s+|[-*+]\s+|\d+\.\s+)/, '');
    return (format === 'bullets' ? '- ' : format === 'numbers' ? `${i + 1}. ` : prefix) + bare;
  }).join('\n');
  return { from: start, to: end, text, selectFrom: start, selectTo: start + text.length };
}
