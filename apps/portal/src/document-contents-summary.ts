import { draftBodyToMarkdown, type DocumentBlock } from '@ossie/shared';

/** A short navigation label, never a replacement for rendering the body. */
export function documentContentsBlockLabel(block: DocumentBlock, position: number): string {
  if (block.type === 'step' || block.type === 'header') return block.title || `Untitled ${block.type === 'step' ? 'Step' : 'heading'}`;
  if (block.type === 'gif') return block.altText || 'GIF';
  if (block.type === 'divider') return 'Divider';
  const line = draftBodyToMarkdown(block.body).split('\n').find(value => value.trim() && !/^\s*(```|~~~|[-*_]{3,}\s*$)/.test(value)) ?? '';
  const text = line.trim().replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-+*]\s+|\d+[.)]\s+)/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\\([\\`*_{}\[\]()#+.!>-])/g, '$1')
    .replace(/[*_`~]/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  if (!text) return `Empty ${block.type} ${position}`;
  return text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text;
}
