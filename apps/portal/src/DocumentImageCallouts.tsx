import { useLayoutEffect, useState, type RefObject } from "react";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { documentCalloutConnector, documentCalloutGutter, layoutDocumentCallouts, type DocumentCalloutPosition } from "./document-callout-layout";
import "./document-image-callouts.css";

type Positions = Record<string, DocumentCalloutPosition>;
const emptyLayout = { positions: {} as Positions, gutter: 0 };

export function useDocumentImageCallouts(
  imageStage: RefObject<HTMLDivElement | null>,
  labels: RefObject<HTMLDivElement | null>,
  annotations: readonly DocumentAnnotation[],
  crop: DocumentCrop | undefined,
  ready: boolean,
) {
  const [layout, setLayout] = useState(emptyLayout);
  useLayoutEffect(() => {
    const stage = imageStage.current, ruler = labels.current;
    const viewport = stage?.firstElementChild;
    if (!ready || !viewport || !ruler) {
      setLayout(emptyLayout);
      return;
    }
    const nodes = Array.from(ruler.children);
    const measure = () => {
      const sizes = nodes.map(node => {
        const { width, height } = node.getBoundingClientRect();
        return { width, height };
      });
      const bounds = viewport.getBoundingClientRect();
      const placed = layoutDocumentCallouts(bounds, annotations, sizes, crop);
      const positions: Positions = {};
      placed.forEach((position, index) => {
        if (position) positions[annotations[index]!.id] = position;
      });
      const next = { positions, gutter: documentCalloutGutter(bounds.height, placed) };
      setLayout(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    nodes.forEach(node => observer.observe(node));
    measure();
    return () => observer.disconnect();
  }, [imageStage, labels, annotations, crop, ready]);
  return layout;
}

export function DocumentImageCallouts({ annotations, positions, contentLanguage }: {
  annotations: readonly DocumentAnnotation[];
  positions: Positions;
  contentLanguage?: string;
}) {
  return <div className="document-image-callouts" aria-hidden="true" lang={contentLanguage}>
    {Object.values(positions).some(position => position.anchor) && <svg className="document-callout-connectors" aria-hidden="true">
      {Object.entries(positions).map(([id, position]) => {
        const points = documentCalloutConnector(position);
        return points && <polyline key={id} points={points} />;
      })}
    </svg>}
    {annotations.map((mark, index) => {
      const position = positions[mark.id];
      if (!position) return null;
      return <span key={mark.id} className={position.kind === "number" ? "document-callout-number" : "document-callout-label"}
        style={{ left: position.left, top: position.top, width: position.width, height: position.height }}>
        {position.kind === "number" ? index + 1 : mark.label}
      </span>;
    })}
  </div>;
}

