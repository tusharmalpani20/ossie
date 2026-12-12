import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { documentCalloutConnector, documentNoteDetails, layoutReaderNotes, measureDocumentCallouts,
  type DocumentCalloutPosition, type ReaderMarker } from "./document-callout-layout";
import "./document-image-callouts.css";

type Notes = {
  annotations: readonly DocumentAnnotation[];
  crop?: DocumentCrop;
  contentLanguage?: string;
};
type Positions = readonly (DocumentCalloutPosition | null)[];
const emptyLayout = { positions: [] as Positions, markers: [] as ReaderMarker[], right: 0, bottom: 0, left: 0, top: 0 };

export function useDocumentImageCallouts(
  labels: RefObject<HTMLDivElement | null>,
  annotations: Notes["annotations"],
  crop: Notes["crop"],
  ready: boolean,
  readerAspectRatio?: number,
) {
  const [layout, setLayout] = useState(emptyLayout);
  useLayoutEffect(() => {
    const ruler = labels.current, frame = ruler?.parentElement;
    const viewport = frame?.firstElementChild;
    if (!ready || !frame || !viewport || !ruler) {
      setLayout(emptyLayout);
      return;
    }
    const measure = () => {
      const bounds = viewport.getBoundingClientRect(), parent = frame.getBoundingClientRect();
      // Always try the unsqueezed image. Measuring the previous marker gutter
      // would keep the key visible after a resize even when labels now fit.
      const measured = readerAspectRatio
        ? layoutReaderNotes({ width: parent.width, height: parent.width / readerAspectRatio }, annotations,
            Array.from(ruler.children, node => node.getBoundingClientRect()), crop)
        : { ...measureDocumentCallouts(frame, viewport, ruler, annotations, crop, true), markers: [] };
      // Preserve the keyboard position before a resize removes the focused key.
      if (readerAspectRatio && !measured.markers.length && parent.width > 0) {
        const figure = frame.closest("figure");
        if (figure?.contains(document.activeElement) &&
            document.activeElement?.matches(".document-key-marker, .document-key-caption")) {
          figure.focus({ preventScroll: true });
        }
      }
      const next = {
        ...measured,
        left: bounds.left - parent.left, top: bounds.top - parent.top,
      };
      setLayout(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(viewport);
    for (const node of ruler.children) observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [labels, annotations, crop, ready, readerAspectRatio]);
  return layout;
}

export function DocumentImageCallouts({ annotations, layout, labels, contentLanguage }: Notes & {
  layout: typeof emptyLayout;
  labels: RefObject<HTMLDivElement | null>;
}) {
  return <>
    <div ref={labels} className="document-callout-measurer" aria-hidden="true" lang={contentLanguage}>
      {annotations.map(mark => <span key={mark.id} className="document-image-note">{mark.label}</span>)}
    </div>
    <div className="document-image-callouts" aria-hidden="true" lang={contentLanguage} style={{ left: layout.left, top: layout.top }}>
      <svg className="document-callout-connectors" aria-hidden="true">
        {layout.positions.map((position, index) => {
          const points = documentCalloutConnector(position);
          return points && <polyline key={index} points={points} />;
        })}
      </svg>
      {annotations.map((mark, index) => {
        const position = layout.positions[index];
        if (!position) return null;
        return <span key={mark.id} className="document-image-note"
          style={{ left: position.left, top: position.top, width: position.width }}>
          {mark.label}
        </span>;
      })}
    </div>
  </>;
}

export function DocumentNoteList({ annotations, crop, contentLanguage, positions, image }: Notes & {
  positions: Positions;
  image?: { src: string; width: number; height: number };
}) {
  const details = documentNoteDetails(annotations, image ?? { width: 0, height: 0 }, crop);
  return <ul className="document-callout-caption-list" aria-label="Screenshot annotations">
    {details.map(({ index, outside, viewBox, maxWidth }) => {
      const mark = annotations[index]!;
      return <li key={mark.id} data-note-index={index} className={positions[index] ? "document-callout-screen-reader" : undefined}>
        {image && !positions[index] && viewBox &&
          <svg aria-hidden="true" viewBox={viewBox} className="document-note-detail"
            preserveAspectRatio="none" style={{ maxWidth }}>
            <image href={image.src} width={image.width} height={image.height} preserveAspectRatio="none" />
          </svg>}
        <span>
          {outside && <span lang="en" className="document-note-outside">Outside crop · </span>}
          <span lang={contentLanguage}>{mark.label}</span>
        </span>
      </li>;
    })}
  </ul>;
}

export function DocumentEditorNote({ mark, outside, contentLanguage, onMove, onEdit }: {
  mark: DocumentAnnotation;
  outside?: boolean;
  contentLanguage?: string;
  onMove(delta: number): void;
  onEdit?: (id: string) => void;
}) {
  return <div className="document-editor-note">
    <div className="document-editor-note-text" aria-live="polite" aria-atomic="true">
      {outside && <span className="document-note-outside">Outside crop · </span>}
      <span lang={contentLanguage}>{mark.label}</span>
    </div>
    <div role="group" aria-label="Screenshot annotations">
      {!outside && <IconButton label="Edit annotation" data-edit-annotation variant="ghost" disabled={!onEdit}
        onClick={() => onEdit?.(mark.id)}><Pencil aria-hidden="true" /></IconButton>}
      <IconButton label="Previous annotation" variant="ghost" onClick={() => onMove(-1)}><ChevronLeft aria-hidden="true" /></IconButton>
      <IconButton label="Next annotation" variant="ghost" onClick={() => onMove(1)}><ChevronRight aria-hidden="true" /></IconButton>
    </div>
  </div>;
}

export function DocumentEditingCallouts({ annotations, crop }: Notes) {
  const labels = useRef<HTMLDivElement>(null);
  const layout = useDocumentImageCallouts(labels, annotations, crop, annotations.length > 0);
  if (!annotations.length) return null;
  return <>
    <DocumentImageCallouts annotations={annotations} layout={layout} labels={labels} />
    {annotations.some((mark, index) => mark.label && !layout.positions[index]) &&
      <DocumentNoteList annotations={annotations} crop={crop} positions={layout.positions} />}
  </>;
}
