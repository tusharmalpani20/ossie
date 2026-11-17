import type { DemoCtaRect } from '@ossie/shared';

type Size = { width: number; height: number };

/** Measure the actual rich caption at the proposed width. A hidden local copy
 * avoids changing selection, saved content, or the live caption during a drag. */
export function measureTextNoteMinimum(caption: HTMLElement, proposedWidth: number, availableWidth: number): Size {
  const copy = caption.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none',
    left: '0', top: '0', width: 'min-content', minWidth: '0', maxWidth: 'none',
    height: 'auto', minHeight: '0', maxHeight: 'none' });
  const name = copy.querySelector<HTMLElement>('.demo-text-note-name');
  const body = copy.querySelector<HTMLElement>('.demo-text-note-body');
  if (name) Object.assign(name.style, { maxHeight: 'none', overflow: 'visible' });
  if (body) Object.assign(body.style, { flex: 'none', overflow: 'visible',
    ...(!body.textContent?.trim() ? { display: 'none' } : {}) });
  // Min-content without forced word breaking measures the longest word. The
  // live wrapping rules are restored before measuring height at the chosen width.
  const wrapping = Array.from(copy.querySelectorAll<HTMLElement>('*')).map(node => [node, node.style.overflowWrap] as const);
  wrapping.forEach(([node]) => { node.style.overflowWrap = 'normal'; });
  caption.parentElement!.append(copy);
  try {
    const width = Math.min(availableWidth, Math.ceil(copy.getBoundingClientRect().width));
    wrapping.forEach(([node, value]) => { node.style.overflowWrap = value; });
    copy.style.width = `${Math.min(availableWidth, Math.max(width, proposedWidth))}px`;
    return { width, height: Math.ceil(copy.getBoundingClientRect().height) };
  } finally { copy.remove(); }
}

/** Content-derived local resize limits; missing geometry never rewrites a rect. */
export function constrainTextNoteSize(rect: DemoCtaRect, bounds: Size | null, minimum?: Size, before?: DemoCtaRect): DemoCtaRect {
  // Moving a caption never turns its presentation minimum into saved source geometry.
  if (before && rect.width === before.width && rect.height === before.height) return rect;
  if (!bounds || !minimum || bounds.width <= 0 || bounds.height <= 0) return rect;
  return { ...rect,
    width: Math.max(rect.width, Math.min(minimum.width / bounds.width, 1 - rect.x)),
    height: Math.max(rect.height, Math.min(minimum.height / bounds.height, 1 - rect.y)),
  };
}
