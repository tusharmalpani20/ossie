import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ossie/ui/components/popover";
import { annotationKind } from "./AnnotationOverlay";
import { layoutDocumentCallouts, type DocumentCalloutPosition } from "./document-callout-layout";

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
      const layout = layoutDocumentCallouts(bounds, annotations, sizes, crop,
        matchMedia("(pointer: coarse)").matches ? 44 : 24);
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

function AnnotationNumber({ mark, number, contentLanguage, position }: {
  mark: DocumentAnnotation;
  number: number;
  contentLanguage?: string;
  position?: DocumentCalloutPosition;
}) {
  const name = `${annotationKind(mark.type)} ${number}`;
  const style: CSSProperties | undefined = position && {
    left: position.left, top: position.top, width: position.width, height: position.height,
  };
  return <Popover>
    <PopoverTrigger className="document-callout-number" aria-label={`Show annotation ${number}: ${name}`} style={style}>
      {number}
    </PopoverTrigger>
    <PopoverContent className="document-callout-popover">
      <PopoverTitle className="font-bold">{name}</PopoverTitle>
      <p lang={contentLanguage}>{mark.label}</p>
    </PopoverContent>
  </Popover>;
}

export function DocumentImageCallouts({ annotations, positions, contentLanguage }: {
  annotations: readonly DocumentAnnotation[];
  positions: Positions;
  contentLanguage?: string;
}) {
  return <div className="document-image-callouts" lang={contentLanguage}>
    {Object.values(positions).some(position => position.anchor) && <svg className="document-callout-connectors" aria-hidden="true">
      {Object.entries(positions).map(([id, { anchor, edge }]) => anchor && edge && (
        <line key={id} x1={anchor.x} y1={anchor.y} x2={edge.x} y2={edge.y} />
      ))}
    </svg>}
    {annotations.map((mark, index) => {
      const position = positions[mark.id];
      if (!position) return null;
      if (position.kind === "number") return <AnnotationNumber key={mark.id} mark={mark} number={index + 1}
        contentLanguage={contentLanguage} position={position} />;
      return <span key={mark.id} className="document-callout-label" aria-hidden="true"
        style={{ left: position.left, top: position.top }}>{mark.label}</span>;
    })}
  </div>;
}

export function DocumentUnplacedCallouts({ annotations, positions, contentLanguage }: {
  annotations: readonly DocumentAnnotation[];
  positions: Positions;
  contentLanguage?: string;
}) {
  const unplaced = annotations.flatMap((mark, index) => positions[mark.id] ? [] : [
    <AnnotationNumber key={mark.id} mark={mark} number={index + 1} contentLanguage={contentLanguage} />,
  ]);
  return unplaced.length ? <div className="document-unplaced-callouts" role="group" aria-label="More screenshot annotations">
    {unplaced}
  </div> : null;
}

