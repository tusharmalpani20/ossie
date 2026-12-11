import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Rect = Size & { left: number; top: number };
type Side = "top" | "right" | "bottom" | "left";
export type DocumentCalloutPosition = Rect & {
  kind: "callout" | "number";
  anchor?: Point;
  via?: Point;
  edge?: Point;
};

const sides: Side[] = ["right", "bottom", "top", "left"];
const inset = 6;
const gap = 12;
const fullImage = { x: 0, y: 0, width: 1, height: 1 };
export const documentRowMarkerGutter = 40;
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

export function layoutDocumentCallouts(
  stage: Size, marks: readonly DocumentAnnotation[], sizes: Size[], crop = fullImage, badgeSize = 24,
): (DocumentCalloutPosition | null)[] {
  const targets = marks.map(mark => targetOf(mark, stage, crop));
  const crowded = crowdedDocumentRows(marks, crop);
  const placed: Rect[] = [];
  const connectors: Rect[] = [];
  const rows = new Map<number, DocumentCalloutPosition>();
  const badgeHeight = 18;
  const orderedRows = crowded.map(index => ({ index, target: targets[index]! }))
    .sort((a, b) => a.target.top + a.target.height / 2 - (b.target.top + b.target.height / 2) || a.index - b.index);
  let nextTop = 0;
  for (const { index, target } of orderedRows) {
    const anchor = { x: target.left + target.width, y: target.top + target.height / 2 };
    const top = Math.max(nextTop, anchor.y - badgeHeight / 2);
    const left = stage.width + 16;
    const via = { x: stage.width, y: anchor.y };
    const edge = { x: left, y: top + badgeHeight / 2 };
    const corridor = connectorBounds(anchor, via);
    const clear = !targets.some((other, i) => other && i !== index && intersects(corridor, other, 1));
    if (clear) connectors.push(corridor);
    rows.set(index, {
      kind: "number", left, top, width: badgeHeight, height: badgeHeight,
      ...(clear ? { anchor, via, edge } : {}),
    });
    nextTop = top + badgeHeight + 4;
  }

  const result = marks.map<DocumentCalloutPosition | null>((mark, index) => {
    const row = rows.get(index);
    if (row) return row;
    const target = targets[index], label = sizes[index];
    if (mark.type === "blur" || !target || !label?.width || !label.height) return null;
    const order = mark.placement ? [mark.placement, ...sides.filter(side => side !== mark.placement)] : sides;
    for (const side of order) {
      const position = candidate(stage, target, label, side);
      if (!position?.anchor || !position.edge) continue;
      const connector = connectorBounds(position.anchor, position.edge);
      if (targets.some((other, i) => other && (intersects(position, other, 4)
        || i !== index && intersects(connector, other, 3)))) continue;
      if (marks.some(other => arrowCrosses(other, position, stage, crop))) continue;
      if (placed.some(other => intersects(position, other, 6) || intersects(connector, other, 3))
        || connectors.some(other => intersects(position, other, 3) || intersects(connector, other, 3))) continue;
      placed.push(position);
      connectors.push(connector);
      return position;
    }
    return null;
  });

  // Prefer a badge near its mark. Targets that still cannot fit one use the
  // space just below the image, where the number cannot obscure its contents.
  const badge = { width: badgeSize, height: badgeSize };
  const positions = result.map<DocumentCalloutPosition | null>((position, index) => {
    const target = targets[index];
    if (position || !target) return position;
    if (stage.width < badgeSize + inset * 2 || stage.height < badgeSize + inset * 2) return null;
    const adjacent = sides.flatMap(side => {
      const option = candidate(stage, target, badge, side);
      return option ? [option] : [];
    });
    const inside = [badgeSize, 16].filter(size => size <= target.width && size <= target.height)
      .map((size): DocumentCalloutPosition => ({
        width: size, height: size, kind: "number",
        left: clamp(target.left + (target.width - size) / 2, inset, stage.width - inset - size),
        top: clamp(target.top + (target.height - size) / 2, inset, stage.height - inset - size),
      }));
    for (const spot of [...adjacent, ...inside]) {
      const connector = spot.anchor && spot.edge
        ? connectorBounds(spot.anchor, spot.edge) : null;
      if (targets.some((other, i) => other && i !== index
        && (intersects(spot, other, 2) || connector && intersects(connector, other, 2)))) continue;
      if (marks.some((other, i) => i !== index && arrowCrosses(other, spot, stage, crop))) continue;
      if (placed.some(other => intersects(spot, other, 4) || connector && intersects(connector, other, 2))
        || connectors.some(other => intersects(spot, other, 2) || connector && intersects(connector, other, 2))) continue;
      placed.push(spot);
      if (connector) connectors.push(connector);
      return { ...spot, kind: "number" };
    }
    return null;
  });
  const pending = targets.flatMap((target, index) => {
    if (!target || positions[index]) return [];
    const y = target.top + target.height;
    const center = target.left + target.width / 2;
    const corner = Math.min(1, target.width / 2);
    // If another row sits underneath the target, attach the line near the
    // target's corner instead of drawing through the row's contents.
    const makeLine = (x: number) => connectorBounds({ x, y }, { x, y: stage.height });
    const corners = [target.left + corner, target.left + target.width - corner];
    const clearOfLabels = [center, ...corners].filter(x => !placed.some(label => intersects(makeLine(x), label, 1)));
    const x = clearOfLabels.find(x => !targets.some((other, i) => i !== index && other && intersects(makeLine(x), other, 1)))
      ?? corners.find(x => clearOfLabels.includes(x)) ?? clearOfLabels[0] ?? center;
    return [{ index, x, y }];
  });
  pending.sort((a, b) => a.x - b.x || a.index - b.index);
  const width = Math.min(badgeSize, stage.width);
  const spacing = width + inset;
  const columns = Math.max(1, Math.floor((stage.width - inset) / spacing));
  let nextLeft = inset;
  pending.forEach(({ index, x, y }, order) => {
    const column = order % columns;
    const row = Math.floor(order / columns);
    const remaining = Math.min(columns - column, pending.length - order) - 1;
    const maxLeft = Math.max(0, stage.width - inset - width - remaining * spacing);
    const left = clamp(x - width / 2, column ? nextLeft : Math.min(inset, maxLeft), maxLeft);
    const top = stage.height + inset + row * (badgeSize + inset);
    const anchor = { x, y }, edge = { x: left + width / 2, y: top };
    const line = connectorBounds(anchor, edge);
    const clear = !targets.some((other, i) => other && i !== index && intersects(line, other, 1))
      && !placed.some(label => intersects(line, label, 1)) && !connectors.some(other => intersects(line, other, 1));
    if (clear) connectors.push(line);
    positions[index] = {
      kind: "number", width, height: badgeSize, left, top, ...(clear ? { anchor, edge } : {}),
    };
    nextLeft = left + spacing;
  });
  return positions;
}

export function documentCalloutGutter(
  imageHeight: number, positions: readonly (DocumentCalloutPosition | null)[],
): number {
  return positions.reduce((height, position) => position && position.top + position.height > imageHeight
    ? Math.max(height, position.top + position.height + inset - imageHeight) : height, 0);
}
