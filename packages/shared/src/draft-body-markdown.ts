import type { DraftBody, DraftBodyBlock, DraftInline } from './draft-types';

// Escape legacy literal text before presenting it as editable Markdown source.
// Native Markdown sources bypass this conversion so authored spacing stays exact.
function literal(text: string): string {
  return text.replace(/([\\`*_{}\[\]()#+.!|<>~-])/g, '\\$1');
}
function inline(node: DraftInline): string {
  if (node.type === 'hardBreak') return '  \n';
  const leading = node.text.match(/^\s*/)?.[0] ?? '', trailing = node.text.match(/\s*$/)?.[0] ?? '';
  const core = node.text.slice(leading.length, node.text.length - trailing.length || undefined);
  if (!core.trim()) return literal(node.text);
  let text = literal(core);
  for (const mark of node.marks ?? []) {
    if (mark.type === 'bold') text = `**${text}**`;
    else if (mark.type === 'italic') text = `*${text}*`;
    else if (mark.type === 'link') text = `[${text}](<${mark.attrs.href.replace(/>/g, '%3E')}>)`;
  }
  return leading + text + trailing;
}
function block(node: DraftBodyBlock): string {
  if (node.type === 'markdown') return node.text;
  if (node.type === 'paragraph') return node.content.map(inline).join('');
  if (node.type === 'heading') return '#'.repeat(node.attrs.level) + ' ' + node.content.map(inline).join('');
  return node.content.map((item, index) => {
    const marker = node.type === 'bulletList' ? '- ' : `${node.attrs.start + index}. `;
    return item.content.map(block).join('\n\n').split('\n').map((line, i) => (i ? ' '.repeat(marker.length) : marker) + line).join('\n');
  }).join('\n');
}
/** Returns literal Markdown source; legacy rich content converts only when edited. */
export function draftBodyToMarkdown(body: DraftBody): string {
  return body.content.map(block).join('\n\n');
}

/** Blank source and the legacy empty paragraph share the same empty-body UI. */
export function draftBodyIsEmpty(body: DraftBody): boolean {
  return body.content.every(node => node.type === 'markdown'
    ? !node.text.trim()
    : node.type === 'paragraph' && node.content.length === 0);
}
