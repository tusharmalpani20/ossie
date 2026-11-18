import { draftBodyToMarkdown, type DemoScreenshotScreen } from "@ossie/shared";
import { layoutGuideBubble } from "../../src/demo-guide-bubble-layout";
import type { documentExportAnnotationColors } from "../document-export-theme";

const xml = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[&<>"']/g, value => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;"})[value]!);
type Rect = { x: number; y: number; width: number; height: number };

export function demoImageOverlay(screen: DemoScreenshotScreen, size: { width: number; height: number },
  colors: Awaited<ReturnType<typeof documentExportAnnotationColors>>, activeId?: string) {
  const { width, height } = size;
  const crop = screen.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const point = (x: number, y: number) => ({ x: (x - crop.x) / crop.width, y: (y - crop.y) / crop.height });
  const rect = (value: Rect) => {
    const origin = point(value.x, value.y);
    return { x: origin.x * width, y: origin.y * height, width: value.width / crop.width * width, height: value.height / crop.height * height };
  };
  const geometry = (r: Rect) => `x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}"`;
  const nodes: string[] = [];
  const warnings: { code: string; overlayId: string }[] = [];
  const notes: { id: string; bounds: Rect }[] = [];
  const label = (value: string, x: number, y: number, ink: string) =>
    `<text x="${x}" y="${y}" fill="${ink}" font-size="13" font-family="sans-serif">${xml(value)}</text>`;
  function card(bounds: Rect, title: string, body = "", fill = colors.surface, ink = colors.foreground) {
    const capacity = Math.max(1, Math.floor((bounds.width - 14) / 7));
    const text = [title, ...body.split(/\s+/u).reduce<string[]>((lines, word) => {
      const previous = lines.at(-1);
      if (!previous || previous.length + word.length + 1 > capacity) lines.push(word);
      else lines[lines.length - 1] += " " + word;
      return lines;
    }, [])].slice(0, Math.max(1, Math.floor((bounds.height - 6) / 17)));
    nodes.push(`<rect ${geometry(bounds)} rx="6" fill="${fill}" stroke="${colors.border}"/>`,
      ...text.map((line, index) => label(line.slice(0, capacity), bounds.x + 7, bounds.y + 15 + 17 * index, ink)));
  }
  for (const overlay of screen.overlays) {
    if (overlay.type === "guide") {
      const p = point(overlay.point.x, overlay.point.y);
      if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
        warnings.push({ code: "hotspot_outside_crop", overlayId: overlay.id }); continue;
      }
      nodes.push(`<circle cx="${p.x * width}" cy="${p.y * height}" r="10" stroke="${colors.border}" stroke-width="2" fill="${colors.main}"/>`);
      continue;
    }
    const bounds = rect(overlay.rect);
    if (bounds.x < -0.01 || bounds.y < -0.01 || bounds.x + bounds.width > width + 0.01 || bounds.y + bounds.height > height + 0.01) {
      warnings.push({ code: "overlay_clipped", overlayId: overlay.id });
    }
    if (overlay.type === "highlight") {
      const color = overlay.color === "primary" ? colors.main : colors.highlight;
      const weight = { low: 1, medium: 2, high: 4 }[overlay.intensity];
      nodes.push(`<rect ${geometry(bounds)} fill="${overlay.style === "scrim" ? color : "none"}" fill-opacity=".24" stroke="${color}" stroke-width="${weight}"/>`);
    } else {
      if (overlay.type === "text") {
        notes.push({ id: overlay.id, bounds });
        card(bounds, overlay.title, draftBodyToMarkdown(overlay.body));
      } else if (overlay.style === "primary") {
        card(bounds, overlay.title, "", colors.main, colors.mainForeground);
      } else {
        card(bounds, overlay.title, "", colors.secondary);
      }
    }
  }
  const active = screen.overlays.find(overlay => overlay.id === activeId && overlay.type === "guide");
  if (active?.type === "guide" && width > 32 && height > 32) {
    const p = point(active.point.x, active.point.y);
    if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) {
      const layout = layoutGuideBubble(size, p, { width: Math.min(width * 0.8, 285),
        height: 44 + 17 * Math.min(6, Math.ceil(active.body.length / 36)) }, active.appearance?.placement ?? "auto");
      const bubble = { x: layout.left, y: layout.top, width: layout.width, height: layout.height };
      for (const note of notes) {
        const r = note.bounds;
        if (r.x < bubble.x + bubble.width && bubble.x < r.x + r.width &&
          r.y < bubble.y + bubble.height && bubble.y < r.y + r.height) warnings.push({ code: "guide_overlaps_note", overlayId: note.id });
      }
      if ((active.appearance?.pointerVisible ?? true) && !layout.overlapsTarget) {
        const x = Math.min(bubble.x + bubble.width, Math.max(bubble.x, layout.target.x));
        const y = Math.min(bubble.y + bubble.height, Math.max(bubble.y, layout.target.y));
        nodes.push(`<line x1="${x}" y1="${y}" x2="${layout.target.x}" y2="${layout.target.y}" stroke="${colors.border}" stroke-width="3"/>`);
      }
      card(bubble, active.title, active.body);
    }
  }
  return { svg: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${nodes.join("")}</svg>`), warnings };
}
