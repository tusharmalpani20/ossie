import { useLayoutEffect, useState, type RefObject } from "react";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { layoutDocumentCallouts, type DocumentCalloutPosition } from "./document-callout-layout";
import "./document-image-callouts.css";

type Positions = Record<string, DocumentCalloutPosition>;

export function useDocumentImageCallouts(
  imageStage: RefObject<HTMLDivElement | null>,
  labels: RefObject<HTMLDivElement | null>,
  annotations: readonly DocumentAnnotation[],
  crop: DocumentCrop | undefined,
  ready: boolean,
) {
  const [positions, setPositions] = useState<Positions>({});
  useLayoutEffect(() => {
    const stage = imageStage.current, ruler = labels.current;
    if (!ready || !stage || !ruler) {
      setPositions(previous => Object.keys(previous).length ? {} : previous);
      return;
    }
    const nodes = Array.from(ruler.children);
    const measure = () => {
      const sizes = nodes.map(node => {
        const { width, height } = node.getBoundingClientRect();
        return { width, height };
      });
      const bounds = stage.getBoundingClientRect();
      const layout = layoutDocumentCallouts(bounds, annotations, sizes, crop);
      const next: Positions = {};
      layout.forEach((position, index) => {
        if (position) next[annotations[index]!.id] = position;
      });
      setPositions(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    nodes.forEach(node => observer.observe(node));
    measure();
    return () => observer.disconnect();
  }, [imageStage, labels, annotations, crop, ready]);
  return positions;
}

export function DocumentImageCallouts({ annotations, positions, contentLanguage }: {
  annotations: readonly DocumentAnnotation[];
  positions: Positions;
  contentLanguage?: string;
}) {
  return <div className="document-image-callouts" aria-hidden="true" lang={contentLanguage}>
    {Object.values(positions).some(position => position.anchor) && <svg className="document-callout-connectors" aria-hidden="true">
      {Object.entries(positions).map(([id, { anchor, edge }]) => anchor && edge && (
        <line key={id} x1={anchor.x} y1={anchor.y} x2={edge.x} y2={edge.y} />
      ))}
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

