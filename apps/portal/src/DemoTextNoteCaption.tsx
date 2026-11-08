import type { DemoOverlayDragHandlers } from './useDemoOverlayDrag';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { DemoTextNote } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';
import './demo-text-note-caption.css';
import { measureTextNoteMinimum } from './demo-text-note-size';

/** A readable presentation minimum fits inside the stage; it never repairs the
 * stored source rectangle. Body scrolling and links stay separate from selection. */
function axis(start: number, size: number, minimum: number) {
    const extent = `min(100%, max(${minimum}px, ${size * 100}%))`;
    const half = `min(50%, max(${minimum / 2}px, ${size * 50}%))`;
    return { extent, start: `clamp(0px, calc(${(start + size / 2) * 100}% - ${half}), calc(100% - ${extent}))` };
}
export function DemoTextNoteCaption({ note, onSelect, onInspect, onEditPosition, selected, disabled, drag, editor }: { drag?: DemoOverlayDragHandlers; editor?: import("react").ReactNode; note: DemoTextNote; onSelect?: () => void; onInspect?: () => void; onEditPosition?: () => void; selected?: boolean; disabled?: boolean }) {
    const caption = useRef<HTMLElement>(null), [minimum, setMinimum] = useState({ width: 0, height: 0 });
    useLayoutEffect(() => {
        const node = caption.current, parent = node?.parentElement;
        if (!node || !parent) return;
        const measure = () => {
            const width = parent.getBoundingClientRect().width;
            if (!width) return;
            const next = measureTextNoteMinimum(node, note.rect.width * width, width);
            setMinimum(previous => previous.width === next.width && previous.height === next.height ? previous : next);
        };
        measure();
        const observer = new ResizeObserver(measure); observer.observe(parent);
        // Refit when font metrics, padding, or wrapping change inside the caption.
        node.querySelectorAll('.demo-text-note-name, .demo-text-note-body').forEach(child => observer.observe(child));
        document.fonts.ready.then(() => { if (caption.current === node) measure(); });
        return () => observer.disconnect();
    }, [note.title, note.body, note.rect.width]);
    const nameId = useId(), horizontal = axis(note.rect.x, note.rect.width, minimum.width), vertical = axis(note.rect.y, note.rect.height, minimum.height);
    return <section ref={caption} data-demo-text-note-id={note.id} className={`demo-text-note-caption${drag ? ' demo-text-note-draggable' : ''}${selected ? ' demo-text-note-selected' : ''}`} style={{ left: horizontal.start, top: vertical.start, width: horizontal.extent, height: vertical.extent }} aria-labelledby={nameId}>
        {onSelect ? <Button id={nameId} variant="noShadow" className="demo-text-note-name" disabled={disabled} aria-pressed={!!selected} aria-label={`Select Text note: ${note.title}`}
            data-demo-overlay-id={note.id} {...drag} onClick={onEditPosition ? onSelect : onInspect ?? onSelect}
            onDoubleClick={() => { if (!disabled) (onInspect ?? onEditPosition)?.(); }}
            onKeyDown={event => {
                drag?.onKeyDown?.(event); if (event.defaultPrevented) return;
                if (event.key === "F2" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !disabled && onEditPosition) {
                    event.preventDefault(); (onInspect ?? onEditPosition)();
                }
            }}>{note.title}</Button>
            : <strong id={nameId} className="demo-text-note-name" tabIndex={0}>{note.title}</strong>}
        <div className="demo-text-note-body" role="region" aria-label={`Text note body: ${note.title}`} tabIndex={0} {...drag} onPointerDown={event => {
            // Links remain usable; prose can be dragged directly without entering settings.
            if ((event.target as Element).closest('a, input, textarea, [contenteditable="true"]')) return;
            drag?.onPointerDown?.(event);
        }} onDoubleClick={() => { if (!disabled) onInspect?.(); }}>
            {editor ?? <DocumentBodyRenderer body={note.body} />}
        </div>
    </section>;
}
