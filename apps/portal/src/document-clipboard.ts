import type { HTMLAttributes } from 'react';
import { DRAFT_BODY_MAX_CHARACTERS, draftBodyLink } from '@ossie/shared';

export type PasteImage = (file: File | null) => void;

export function clipboardImage(data: DataTransfer): File | null {
  const file = data.files[0];
  if (data.files.length !== 1 || !file?.size || !/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) return null;
  // Some clipboard providers give a blob an extensionless name.
  return /\.(png|jpe?g|webp|gif)$/i.test(file.name)
    ? file : new File([file], `Screenshot.${file.type.split('/')[1]}`, { type: file.type });
}

/** A file drop must never reach the text editor's native replace-selection behavior. */
export function stepImageEvents(paste: PasteImage): HTMLAttributes<HTMLElement> {
  return {
    onDragOverCapture(event) {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    },
    onDropCapture(event) {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.stopPropagation();
      paste(clipboardImage(event.dataTransfer));
    },
    onPasteCapture(event) {
      if (!event.clipboardData.files.length || event.clipboardData.getData('text/plain').trim()) return;
      event.preventDefault();
      event.stopPropagation();
      paste(clipboardImage(event.clipboardData));
    },
  };
}

function code(text: string, block: boolean) {
  const runs = text.match(/`+/g) ?? [];
  const fence = '`'.repeat(runs.reduce((size, run) => Math.max(size, run.length + 1), block ? 3 : 1));
  if (block) return `\n\n${fence}\n${text.replace(/\n$/, '')}\n${fence}\n\n`;
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return fence + pad + text + pad + fence;
}

/** Read only an inert template. Never mount clipboard nodes or request image URLs. */
function richMarkdown(html: string, plain: string) {
  if (html.length > DRAFT_BODY_MAX_CHARACTERS * 10) return plain;
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  if (plain && root.querySelector('pre[data-markdown-source], [data-pm-slice]')) return plain;
  root.querySelectorAll('script, style, noscript, template, iframe, object, embed, svg, math, img, [hidden]').forEach(element => element.remove());
  if (!root.textContent?.trim()) return plain;
  let rich = false;
  function read(node: Node, depth: number): string {
    if (depth > 48) throw new Error('Clipboard formatting is nested too deeply.');
    if (node.nodeType === Node.TEXT_NODE)
      return (node.textContent ?? '').replace(/\s+/g, ' ').replace(/([\\`*_\[\]<>~])/g, '\\$1');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const child = (item: Node) => read(item, depth + 1);
    const tag = el.localName;
    if (tag === 'br') return '  \n';
    if (tag === 'pre' || tag === 'code') {
      rich = true;
      return code(el.textContent ?? '', tag === 'pre');
    }
    if (tag === 'ol' || tag === 'ul') {
      rich = true;
      const start = tag === 'ol' ? (el as HTMLOListElement).start : 1;
      const items = Array.from(el.children).filter(item => item.localName === 'li');
      const lines = items.map((item, index) => {
        const prefix = tag === 'ol' ? `${start + index}. ` : '- ';
        return prefix + child(item).trim().split('\n').join('\n' + ' '.repeat(prefix.length));
      });
      return '\n\n' + lines.join('\n') + '\n\n';
    }
    if (tag === 'table') {
      const rows = Array.from((el as HTMLTableElement).rows, row =>
        Array.from(row.cells, cell => child(cell).trim().replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '\\|')));
      const columns = rows[0]?.length;
      if (columns && rows.every(row => row.length === columns)) {
        rich = true;
        rows.splice(1, 0, Array(columns).fill('---'));
        return '\n\n' + rows.map(row => '| ' + row.join(' | ') + ' |').join('\n') + '\n\n';
      }
    }
    let text = Array.from(el.childNodes, child).join('');
    if (!text.trim()) return text;
    if (/^h[1-6]$/.test(tag)) {
      rich = true;
      return '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + text.trim() + '\n\n';
    }
    if (tag === 'a') {
      try {
        const href = draftBodyLink(el.getAttribute('href'));
        rich = true;
        return '[' + text + '](<' + href.replace(/</g, '%3C').replace(/>/g, '%3E') + '>)';
      } catch { return text; }
    }
    const bold = /^(b|strong)$/.test(tag) || /^(bold|[6-9]00)$/.test(el.style.fontWeight);
    const italic = /^(i|em)$/.test(tag) || el.style.fontStyle === 'italic';
    const marker = /^(s|del|strike)$/.test(tag) ? '~~' : (bold ? '**' : '') + (italic ? '*' : '');
    if (marker) {
      rich = true;
      text = (text.startsWith(' ') ? ' ' : '') + marker + text.trim() + marker + (text.endsWith(' ') ? ' ' : '');
    }
    return /^(p|div|section|article)$/.test(tag) ? '\n\n' + text + '\n\n' : text;
  }
  try {
    const result = Array.from(root.childNodes, node => read(node, 0)).join('').trim().replace(/\n(?: *\n){2,}/g, '\n\n');
    return (rich || !plain) && result ? result : plain;
  } catch { return plain; }
}

export function clipboardMarkdown(data: DataTransfer) {
  const plain = data.getData('text/plain');
  const html = data.getData('text/html');
  const source = data.getData('text/markdown') || (html ? richMarkdown(html, plain) : plain);
  return source.replace(/\r\n?/g, '\n');
}
