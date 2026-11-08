import { resolveDemoGuideDestination, type DemoChapter, type DemoDraft, type DemoOverlay, type DemoScreen, type DraftBody } from "@ossie/shared";
export type HistoryChange = {
  label: string; before: string | null; after: string | null;
  // Text note rows carry the exact safe rich bodies; legacy plain rows stay unchanged.
  richBody?: { before: DraftBody | null; after: DraftBody | null };
};

type ScreenRecord = { screen: DemoScreen; chapter: DemoChapter; index: number; number: number };
type GuideRecord = { guide: DemoOverlay; screen: ScreenRecord; index: number };
function records(draft: DemoDraft | null) {
  const chapters = new Map((draft?.chapters ?? []).map((chapter, index) => [chapter.id, { chapter, index }]));
  const screens = new Map<string, ScreenRecord>(), guides = new Map<string, GuideRecord>();
  let number = 0;
  for (const { chapter } of chapters.values()) chapter.screens.forEach((screen, index) => {
    const row = { screen, chapter, index, number: ++number };
    screens.set(screen.id, row);
    screen.overlays.forEach((guide, index) => guides.set(guide.id, { guide, screen: row, index }));
  });
  return { draft, chapters, screens, guides };
}
type Records = ReturnType<typeof records>;
const union = <T>(before: Map<string, T>, after: Map<string, T>) => [...new Set([...before.keys(), ...after.keys()])];
const placements = { auto: "Automatic", top: "Above", right: "Right", bottom: "Below", left: "Left" } as const;

/** Only immutable canonical fields are compared; retained native ownership is not a visible edit. */
export function demoHistoryChanges(before: DemoDraft | null, after: DemoDraft): HistoryChange[] {
  const old = records(before), current = records(after), changes: HistoryChange[] = [];
  const text = (label: string, previous: string | null, next: string | null) => {
    if (previous !== next) changes.push({ label, before: previous, after: next });
  };
  // Stable human record numbers distinguish swapped duplicate titles without making IDs the heading.
  const chapterIds = union(old.chapters, current.chapters), screenIds = union(old.screens, current.screens), guideIds = union(old.guides, current.guides);
  const chapterName = (r: Records, id: string) => {
    const row = r.chapters.get(id);
    return row ? `Chapter ${row.index + 1}: “${row.chapter.title}” (record ${chapterIds.indexOf(id) + 1})` : "Unavailable Chapter";
  };
  const screenName = (r: Records, id: string) => {
    const row = r.screens.get(id);
    return row ? `Screen ${row.number}: “${row.screen.title}” (record ${screenIds.indexOf(id) + 1}) · ${chapterName(r, row.chapter.id)}` : "Unavailable Screen";
  };
  const guideName = (r: Records, id: string) => {
    const row = r.guides.get(id)!;
    return `${row.guide.type === "text" ? "Text note" : row.guide.type === "highlight" ? "Highlight" : row.guide.type === "cta" ? "CTA" : "Guide"} ${row.index + 1}: “${row.guide.title}” (record ${guideIds.indexOf(id) + 1}) · ${screenName(r, row.screen.screen.id)}`;
  };
  const order = (label: string, previous: string[] | null, next: string[] | null, name: (r: Records, id: string) => string) => {
    if (JSON.stringify(previous) !== JSON.stringify(next))
      text(label, previous === null ? null : previous.map(id => name(old, id)).join("\n"), next === null ? null : next.map(id => name(current, id)).join("\n"));
  };
  const authored = (r: Records, guide: DemoOverlay) => {
    if (guide.type !== "guide" && guide.type !== "cta") return null;
    const destination = guide.destination;
    switch (destination.type) {
      case "none": return "Stay on this screen";
      case "next": return "Next Screen";
      case "finish": return "Finish";
      case "url": return `External URL: ${destination.url}`;
      case "screen": return `Specific Screen: ${screenName(r, destination.screenId)} · Recorded Screen ID: ${destination.screenId}`;
      case "chapter": return `Chapter: ${chapterName(r, destination.chapterId)} · Recorded Chapter ID: ${destination.chapterId}`;
    }
  };
  const resolution = (r: Records, id: string) => {
    const guide = r.guides.get(id)?.guide;
    if (!guide || (guide.type !== "guide" && guide.type !== "cta")) return null;
    const route = resolveDemoGuideDestination(r.draft!, id);
    const signature = JSON.stringify([route.status, route.issue, route.targetScreenId, route.targetChapterId, route.url]);
    const message = route.status === "stay" ? "Stay on this screen"
      : route.status === "finish" ? "Completes the Demo"
      : route.status === "external" ? `External URL: ${route.url}`
      : route.status === "resolved" ? `${screenName(r, route.targetScreenId!)} · Recorded Screen ID: ${route.targetScreenId}`
      : route.issue === "terminal-next" ? "Next Screen unavailable: this is the last Screen"
      : route.issue === "empty-chapter" ? "Chapter destination unavailable: the Chapter has no Screens"
      : route.issue === "missing-chapter" ? "Chapter destination unavailable: the Chapter is not present"
      : "Screen destination unavailable: the Screen is not present";
    return { signature, message };
  };
  text("Demo title", before?.title ?? null, after.title);
  text("Demo summary", before?.summary ?? null, after.summary);
  order("Chapter order", before ? before.chapters.map(c => c.id) : null, after.chapters.map(c => c.id), chapterName);
  const startBefore = before?.chapters[0]?.screens[0]?.id ?? null, startAfter = after.chapters[0]?.screens[0]?.id ?? null;
  if (!before || startBefore !== startAfter)
    text("Starting Screen", before ? startBefore ? screenName(old, startBefore) : "No starting Screen" : null, startAfter ? screenName(current, startAfter) : "No starting Screen");
  for (const id of chapterIds) {
    const previous = old.chapters.get(id), next = current.chapters.get(id), label = chapterName(previous ? old : current, id);
    text(`${label} · presence`, previous ? "Present" : null, next ? "Present" : null);
    text(`${label} · title`, previous?.chapter.title ?? null, next?.chapter.title ?? null);
    order(`${label} · Screen order`, previous ? previous.chapter.screens.map(s => s.id) : null, next ? next.chapter.screens.map(s => s.id) : null, screenName);
  }
  for (const id of screenIds) {
    const previous = old.screens.get(id), next = current.screens.get(id), label = screenName(previous ? old : current, id);
    text(`${label} · presence`, previous ? "Present" : null, next ? "Present" : null);
    if (!previous || !next || previous.chapter.id !== next.chapter.id || previous.index !== next.index)
      text(`${label} · placement`, previous ? `${chapterName(old, previous.chapter.id)} · position ${previous.index + 1}` : null, next ? `${chapterName(current, next.chapter.id)} · position ${next.index + 1}` : null);
    const field = (name: string, read: (screen: DemoScreen) => string | null) => text(`${label} · ${name}`, previous ? read(previous.screen) : null, next ? read(next.screen) : null);
    field("title", s => s.title); field("alt text", s => 'cardKind' in s ? null : s.altText);
    field("recorded screenshot", s => 'cardKind' in s ? null : `Recorded Media Asset: ${s.assetId}`);
    field("source dimensions", s => 'cardKind' in s ? null : `${s.width} × ${s.height} pixels`);
    field("image fit", s => 'cardKind' in s ? null : s.fit === "contain" ? "Contain" : s.fit);
    field("retained crop", s => {
      if ('cardKind' in s || !s.crop) return null;
      // Literal source fractions keep even tiny retained geometry changes visible.
      const { x, y, width, height } = s.crop;
      return `Source image fractions (0–1): left ${x}; top ${y}; width ${width}; height ${height}`;
    });
    field("card kind", s => 'cardKind' in s ? s.cardKind === 'welcome' ? 'Welcome card' : 'Finish card' : null);
    const oldCardBody = previous && 'cardKind' in previous.screen ? previous.screen.body : null;
    const newCardBody = next && 'cardKind' in next.screen ? next.screen.body : null;
    if (JSON.stringify(oldCardBody) !== JSON.stringify(newCardBody)) changes.push({label: `${label} · card body`, before: oldCardBody ? "Rich text body" : null, after: newCardBody ? "Rich text body" : null, richBody: {before:structuredClone(oldCardBody),after:structuredClone(newCardBody)}});
    order(`${label} · ${[...(previous?.screen.overlays??[]),...(next?.screen.overlays??[])].some(overlay=>overlay.type!=="guide") ? "Overlay" : "Guide"} order`, previous ? previous.screen.overlays.map(g => g.id) : null, next ? next.screen.overlays.map(g => g.id) : null, guideName);
  }
  for (const id of guideIds) {
    const previous = old.guides.get(id), next = current.guides.get(id), label = guideName(previous ? old : current, id);
    text(`${label} · presence`, previous ? "Present" : null, next ? "Present" : null);
    if (!previous || !next || previous.screen.screen.id !== next.screen.screen.id || previous.index !== next.index)
      text(`${label} · placement`, previous ? `${screenName(old, previous.screen.screen.id)} · position ${previous.index + 1}` : null, next ? `${screenName(current, next.screen.screen.id)} · position ${next.index + 1}` : null);
    const field = (name: string, read: (guide: DemoOverlay) => string | null) => text(`${label} · ${name}`, previous ? read(previous.guide) : null, next ? read(next.guide) : null);
    field("title", g => g.title); field("body", g => g.type === "guide" ? g.body : null); field("accessible text", g => g.type === "guide" || g.type === "cta" ? g.accessibleText : null);
    field("point", g => g.type === "guide" ? `Left ${g.point.x * 100}%; top ${g.point.y * 100}%` : null);
    field("CTA rectangle", g => g.type === "cta" ? `Left ${g.rect.x * 100}%; top ${g.rect.y * 100}%; width ${g.rect.width * 100}%; height ${g.rect.height * 100}%` : null);
    field("Text note rectangle", g => g.type === "text" ? `Left ${g.rect.x * 100}%; top ${g.rect.y * 100}%; width ${g.rect.width * 100}%; height ${g.rect.height * 100}%` : null);
    const oldBody = previous?.guide.type === "text" ? previous.guide.body : null;
    const newBody = next?.guide.type === "text" ? next.guide.body : null;
    if (JSON.stringify(oldBody) !== JSON.stringify(newBody)) changes.push({
      label: `${label} · body`, before: oldBody ? "Rich text body" : null,
      after: newBody ? "Rich text body" : null,
      richBody: {before: structuredClone(oldBody), after: structuredClone(newBody)},
    });
    field("Highlight rectangle", g => g.type === "highlight" ? `Left ${g.rect.x * 100}%; top ${g.rect.y * 100}%; width ${g.rect.width * 100}%; height ${g.rect.height * 100}%` : null);
    field("Highlight style", g => g.type === "highlight" ? g.style === "outline" ? "Outline" : "Scrim" : null);
    field("Highlight intensity", g => g.type === "highlight" ? g.intensity[0]!.toUpperCase() + g.intensity.slice(1) : null);
    field("Highlight color", g => g.type === "highlight" ? g.color === "primary" ? "Primary" : "Highlight" : null);
    field("tooltip", g => g.type === "highlight" ? g.tooltip : null);
    field("CTA style", g => g.type === "cta" ? g.style === "primary" ? "Primary" : "Neutral" : null);
    field("trigger", g => g.type === "guide" || g.type === "cta" ? g.trigger === "click" ? "Click" : g.trigger : null);
    field("enabled", g => g.enabled ? "Enabled" : "Disabled");
    field("bubble placement", g => g.type === "guide" ? placements[g.appearance?.placement ?? "auto"] : null);
    field("pointer visibility", g => g.type === "guide" ? (g.appearance?.pointerVisible ?? true) ? "Shown" : "Hidden" : null);
    if (!previous || !next || JSON.stringify(previous.guide.type === "guide" || previous.guide.type === "cta" ? previous.guide.destination : null) !== JSON.stringify(next.guide.type === "guide" || next.guide.type === "cta" ? next.guide.destination : null))
      text(`${label} · authored destination`, previous ? authored(old, previous.guide) : null, next ? authored(current, next.guide) : null);
    const beforeRoute = previous ? resolution(old, id) : null, afterRoute = next ? resolution(current, id) : null;
    if (beforeRoute?.signature !== afterRoute?.signature)
      text(`${label} · resolved destination`, beforeRoute?.message ?? null, afterRoute?.message ?? null);
  }
  return changes;
}
