/** Only same-content Preview toggles bypass a leave-editor guard; private context stays mounted. */
export function isDemoPreviewTransition(from: string, to: string, contentId: string): boolean {
  const current = new URL(from, "https://ossie.invalid"), next = new URL(to, "https://ossie.invalid");
  if (current.origin !== next.origin || current.pathname !== next.pathname ||
    current.searchParams.get("contentId") !== contentId || next.searchParams.get("contentId") !== contentId ||
    (current.searchParams.get("demoPreview") === "1") === (next.searchParams.get("demoPreview") === "1")) return false;
  for (const url of [current, next]) {
    url.searchParams.delete("demoPreview"); url.searchParams.delete("contentEdit"); url.searchParams.sort();
  }
  return current.search === next.search && current.hash === next.hash;
}
