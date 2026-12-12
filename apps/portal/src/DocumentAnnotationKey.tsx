import { useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@ossie/ui/components/button";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { annotationIntersectsCrop } from "./annotation-geometry";
import type { ReaderMarker } from "./document-callout-layout";
import "./document-annotation-key.css";

/** A single reading order links the image, its markers and the caption list.
 * Pointer and keyboard previews temporarily override the pinned selection. */
export function useDocumentAnnotationKey(markers: ReaderMarker[], annotations: readonly DocumentAnnotation[],
  crop?: DocumentCrop | null, contentLanguage?: string) {
  const id = useId();
  const buttons = useRef(new Map<string, HTMLElement>());
  const [pinned, pin] = useState<string | null>(null);
  const [pointed, hover] = useState<string | null>(null);
  const [focused, focus] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!markers.length) {
      hover(null);
      focus(null);
      pin(null);
    }
  }, [markers.length]);
  if (!markers.length) return null;

  const active = pointed ?? focused ?? pinned;
  function select(next: string | null) {
    hover(null);
    focus(null);
    pin(next);
  }
  const toggle = (markId: string) => select(pinned === markId ? null : markId);
  function actions(mark: DocumentAnnotation, number: number) {
    return {
      "data-note-number": number,
      "data-active": active === mark.id,
      "aria-pressed": pinned === mark.id,
      onPointerEnter: (event: PointerEvent) => { if (event.pointerType !== "touch") hover(mark.id); },
      onPointerLeave: () => hover(null),
      onFocus: (event: FocusEvent) => {
        if (event.currentTarget.matches(":focus-visible")) { hover(null); focus(mark.id); }
      },
      onBlur: () => focus(null),
      onClick: () => toggle(mark.id),
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key !== "Escape" || !active) return;
        event.stopPropagation();
        event.preventDefault();
        select(null);
      },
    };
  }

  const pairs = markers.flatMap((marker, i) => {
    const mark = annotations[marker.index];
    if (!mark) return [];
    const number = i + 1;
    return [{ mark, marker, number, captionId: id + "-" + number, handlers: actions(mark, number) }];
  });
  return {
    review: { active, hover, toggle(markId: string) {
      // Clicking the SVG should give Escape and Tab the same starting point
      // as clicking its marker, even inside the modal preview.
      buttons.current.get(markId)?.focus({ preventScroll: true });
      toggle(markId);
    } },
    markers: pairs.map(({ mark, marker, number, captionId, handlers }) =>
      <Button type="button" key={mark.id} className="document-key-marker" variant="ghost"
        ref={node => { if (node) buttons.current.set(mark.id, node); else buttons.current.delete(mark.id); }}
        aria-label={`Annotation ${number}`} aria-describedby={captionId} {...handlers}
        style={{ left: marker.left, top: marker.top, width: marker.size, height: marker.size }}>
        {number}
      </Button>),
    captions: <ul className="document-annotation-key document-callout-caption-list" aria-label="Screenshot annotations">
      {pairs.map(({ mark, number, captionId, handlers }) =>
        <li key={mark.id}>
          <Button type="button" className="document-key-caption" variant="ghost" {...handlers}>
            <span className="document-key-number">{number}</span>
            <span id={captionId} lang={contentLanguage}>{mark.label}</span>
          </Button>
        </li>)}
      {annotations.filter(mark => !annotationIntersectsCrop(mark, crop ?? undefined)).map(mark =>
        <li key={mark.id} className="document-key-outside">
          <span>Outside crop · <span lang={contentLanguage}>{mark.label}</span></span>
        </li>)}
    </ul>,
  };
}
