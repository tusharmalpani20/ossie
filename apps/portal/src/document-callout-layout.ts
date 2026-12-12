import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { annotationIntersectsCrop } from "./annotation-geometry";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Rect = Size & { left: number; top: number };
type Side = "top" | "right" | "bottom" | "left";
export type DocumentCalloutPosition = Rect & {
  kind: "callout" | "row";
  anchor?: Point;
  via?: Point;
  edge?: Point;
};

const sides: Side[] = ["right", "bottom", "top", "left"];
const inset = 6;
const gap = 12;
const fullImage = { x: 0, y: 0, width: 1, height: 1 };
const noteGap = 24;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function documentCalloutConnector(position?: DocumentCalloutPosition | null) {
  if (!position?.anchor || !position.edge) return null;
  return [position.anchor, ...(position.via ? [position.via] : []), position.edge]
    .map(({ x, y }) => `${x},${y}`).join(" ");
}

function intersects(a: Rect, b: Rect, space = 0) {
  return a.left + a.width + space > b.left && b.left + b.width + space > a.left
    && a.top + a.height + space > b.top && b.top + b.height + space > a.top;
}

function targetOf(mark: DocumentAnnotation, stage: Size, crop: DocumentCrop): Rect | null {
  const x = (value: number) => (value - crop.x) / crop.width * stage.width;
  const y = (value: number) => (value - crop.y) / crop.height * stage.height;
  if (mark.type === "arrow") {
    const left = x(mark.endX), top = y(mark.endY);
    return left < 0 || left > stage.width || top < 0 || top > stage.height
      ? null : { left, top, width: 0, height: 0 };
  }
  const left = Math.max(0, x(mark.x)), right = Math.min(stage.width, x(mark.x + mark.width));
  const top = Math.max(0, y(mark.y)), bottom = Math.min(stage.height, y(mark.y + mark.height));
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

// Detect neighboring wide, shallow marks in source coordinates so reader and
// print agree even when their measured label sizes and screenshot widths differ.
export function crowdedDocumentRows(marks: readonly DocumentAnnotation[], crop = fullImage) {
  const rows = marks.map(mark => {
    const target = targetOf(mark, { width: 1, height: 1 }, crop);
    return mark.type !== "arrow" && mark.type !== "blur" && target && target.width >= .5 && target.height <= .29
      ? target : null;
  });
  return rows.flatMap((row, index) => row && rows.some((other, i) =>
    other && i !== index && Math.min(row.left + row.width, other.left + other.width) - Math.max(row.left, other.left) >= .4
    && Math.abs(row.top + row.height / 2 - other.top - other.height / 2) >= Math.min(row.height, other.height) / 2
    && Math.max(row.top, other.top) - Math.min(row.top + row.height, other.top + other.height) <= .04
  ) ? [index] : []);
}

function candidate(stage: Size, target: Rect, label: Size, side: Side): DocumentCalloutPosition | null {
  if (label.width + inset * 2 > stage.width || label.height + inset * 2 > stage.height) return null;
  const centerX = target.left + target.width / 2, centerY = target.top + target.height / 2;
  const horizontal = side === "left" || side === "right";
  const left = horizontal
    ? side === "left" ? target.left - gap - label.width : target.left + target.width + gap
    : clamp(centerX - label.width / 2, inset, stage.width - label.width - inset);
  const top = horizontal
    ? clamp(centerY - label.height / 2, inset, stage.height - label.height - inset)
    : side === "top" ? target.top - gap - label.height : target.top + target.height + gap;
  if (left < inset || top < inset || left + label.width > stage.width - inset || top + label.height > stage.height - inset) return null;
  const anchor = {
    x: horizontal ? side === "left" ? target.left : target.left + target.width : centerX,
    y: horizontal ? centerY : side === "top" ? target.top : target.top + target.height,
  };
  const edge = {
    x: horizontal ? side === "left" ? left + label.width : left : clamp(anchor.x, left + 5, left + label.width - 5),
    y: horizontal ? clamp(anchor.y, top + 5, top + label.height - 5) : side === "top" ? top + label.height : top,
  };
  return { width: label.width, height: label.height, left, top, anchor, edge, kind: "callout" };
}

function connectorBounds(anchor: Point, edge: Point): Rect {
  return {
    left: Math.min(anchor.x, edge.x), top: Math.min(anchor.y, edge.y),
    width: Math.abs(anchor.x - edge.x), height: Math.abs(anchor.y - edge.y),
  };
}

function arrowCrosses(mark: DocumentAnnotation, rect: Rect, stage: Size, crop: DocumentCrop) {
  if (mark.type !== "arrow") return false;
  let enter = 0, leave = 1;
  // Clip the arrow segment against both axes of the label's bounds.
  for (const [start, end, low, high] of [
    [(mark.x - crop.x) / crop.width * stage.width, (mark.endX - crop.x) / crop.width * stage.width,
      rect.left - 4, rect.left + rect.width + 4],
    [(mark.y - crop.y) / crop.height * stage.height, (mark.endY - crop.y) / crop.height * stage.height,
      rect.top - 4, rect.top + rect.height + 4],
  ] as const) {
    if (start === end) {
      if (start < low || start > high) return false;
      continue;
    }
    const a = (low - start) / (end - start), b = (high - start) / (end - start);
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return false;
  }
  return true;
}

// Keep the original row order even when annotations were drawn bottom to top.
// The horizontal segment stays at the row centre. All vertical adjustment
// happens outside the screenshot, in the same order on both ends of the gap.
function rowNotes(
  stage: Size, marks: readonly DocumentAnnotation[], sizes: Size[], crop: DocumentCrop, targets: (Rect | null)[],
) {
  const notes = marks.map<DocumentCalloutPosition | null>(() => null);
  const rows = targets.flatMap((target, index) => {
    const size = sizes[index];
    if (!target || !size || !size.width || !size.height || !marks[index]!.label.trim()) return [];
    const anchor = { x: target.left + target.width, y: target.top + target.height / 2 };
    const via = { x: stage.width, y: anchor.y };
    const line = connectorBounds(anchor, via);
    if (line.width > stage.width * .3 || targets.some((other, i) =>
      other && i !== index && intersects(line, other, 2)) ||
      marks.some((mark, i) => i !== index && arrowCrosses(mark, line, stage, crop))) return [];
    return [{ index, anchor, via, size }];
  }).sort((a, b) => a.anchor.y - b.anchor.y);

  // Large groups and paragraphs need normal page flow, especially for print.
  const stack = rows.reduce((sum, row) => sum + row.size.height + inset, inset);
  if (stack > stage.height + 110 || rows.some(row => row.size.height > 112)) return notes;
  let bottom = Math.max(stage.height, stack);
  for (const row of rows.reverse()) {
    const { index, anchor, via, size } = row;
    const top = Math.min(anchor.y - size.height / 2, bottom - inset - size.height);
    notes[index] = { kind: "row", left: stage.width + noteGap, top, width: size.width, height: size.height, anchor, via };
    bottom = top;
  }
  let next = inset;
  for (const { index } of rows.reverse()) {
    const note = notes[index]!;
    note.top = Math.max(next, note.top);
    note.edge = { x: note.left, y: note.top + note.height / 2 };
    next = note.top + note.height + inset;
  }
  return notes;
}

export function layoutDocumentCallouts(
  stage: Size, marks: readonly DocumentAnnotation[], sizes: Size[], crop = fullImage, sideColumn = false,
): (DocumentCalloutPosition | null)[] {
  const targets = marks.map(mark => targetOf(mark, stage, crop));
  if (crowdedDocumentRows(marks, crop).length)
    return sideColumn ? rowNotes(stage, marks, sizes, crop, targets) : marks.map(() => null);
  const placed: Rect[] = [];
  const connectors: Rect[] = [];
  return marks.map<DocumentCalloutPosition | null>((mark, index) => {
    const target = targets[index], label = sizes[index];
    if (mark.type === "blur" || !mark.label.trim() || !target || !label?.width || !label.height) return null;
    const order = mark.placement ? [mark.placement, ...sides.filter(side => side !== mark.placement)] : sides;
    for (const side of order) {
      const position = candidate(stage, target, label, side);
      if (!position?.anchor || !position.edge) continue;
      const connector = connectorBounds(position.anchor, position.edge);
      if (targets.some((other, i) => other && (intersects(position, other, 4)
        || i !== index && intersects(connector, other, 3)))) continue;
      if (marks.some((other, i) => arrowCrosses(other, position, stage, crop)
        || i !== index && arrowCrosses(other, connector, stage, crop))) continue;
      if (placed.some(other => intersects(position, other, 6) || intersects(connector, other, 3))
        || connectors.some(other => intersects(position, other, 3) || intersects(connector, other, 3))) continue;
      placed.push(position);
      connectors.push(connector);
      return position;
    }
    return null;
  });
}

/** Reader, editor, packaged HTML and PDF all measure the final font and image.
 * Never resize an active drawing surface while a pointer gesture is in progress. */
export function measureDocumentCallouts(
  frame: Element, viewport: Element, labels: Element, annotations: readonly DocumentAnnotation[],
  crop?: DocumentCrop, editing = false,
) {
  const bounds = viewport.getBoundingClientRect();
  const sizes = Array.from(labels.children, label => label.getBoundingClientRect());
  const width = frame.getBoundingClientRect().width;
  const column = !editing && !frame.hasAttribute("data-compact-notes")
    && width >= 510 && crowdedDocumentRows(annotations, crop).length > 0;
  const room = column ? labels.getBoundingClientRect().width + noteGap + inset : 0;
  const stage = room && bounds.width
    ? { width: width - room, height: bounds.height * (width - room) / bounds.width }
    : bounds;
  const positions = layoutDocumentCallouts(stage, annotations, sizes, crop, column);
  const right = positions.some(position => position?.kind === "row") ? room : 0;
  const bottom = positions.reduce((extra, note) => note?.kind === "row"
    ? Math.max(extra, note.top + note.height + inset - stage.height) : extra, 0);
  return { positions, right, bottom };
}

/** Pair hard-to-place notes with a clipped detail instead of a numbered key.
 * Never expose pixels outside the crop or bypass a visual blur with a duplicate. */
export function documentNoteDetails(
  marks: readonly DocumentAnnotation[], source: Size, crop = fullImage,
) {
  const hasBlur = marks.some(mark => mark.type === "blur");
  return marks.map((mark, index) => {
    const target = targetOf(mark, { width: 1, height: 1 }, crop);
    // The tip can be clipped while the arrow shaft is still visible.
    if (!target) return { index, outside: !annotationIntersectsCrop(mark, crop), center: Infinity };
    const center = target.top + target.height / 2;
    if (hasBlur || target.width < .14 || target.height > .35 || !source.width || !source.height)
      return { index, center };
    const left = (crop.x + target.left * crop.width) * source.width;
    const top = (crop.y + target.top * crop.height) * source.height;
    const width = target.width * crop.width * source.width;
    const height = target.height * crop.height * source.height;
    return { index, center, viewBox: [left, top, width, height].join(" "), maxWidth: Math.min(width, 84 * width / height) };
  }).sort((a, b) => a.center - b.center);
}
