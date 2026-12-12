import { validateCaptureRetakeReview } from "./capture-retake";
import type { CaptureReviewedAction, CaptureRetakeReviewView } from "./capture-retake-review";
import type { CaptureSnapshot } from "./capture-ui-types";

// One active capture per extension. This is discarded with the browser session.
// Store only editable fields, never the captured page or its screenshot.
const key = "ossie.reviewEdits";

export function reviewIdentity(capture: CaptureSnapshot) {
  const { origin, instanceId, actorId, organizationId, projectId, kind } = capture.scope;
  return JSON.stringify([origin, instanceId, actorId, organizationId, projectId, kind,
    capture.session?.id, capture.session?.confirmedCount,
    capture.retake?.results.map(r => [r.operationId, r.choice])]);
}

export async function clearReviewEdits() {
  const storage = chrome.storage?.session;
  if (!storage) return;
  try { await storage.remove(key); }
  catch { await storage.set({ [key]: null }); }
}

export async function hasReviewEdits(identity: string) {
  const saved = (await chrome.storage?.session?.get(key))?.[key];
  return !!saved && typeof saved === "object" && "identity" in saved && saved.identity === identity;
}

export function watchReviewEdits(identity: string, refresh: () => void) {
  const events = chrome.storage?.onChanged;
  if (!events) return;
  function changed(changes: Record<string, chrome.storage.StorageChange>, area: string) {
    if (area !== "session") return;
    const saved = changes[key]?.newValue;
    if (saved && typeof saved === "object" && "identity" in saved && saved.identity === identity) refresh();
  }
  events.addListener(changed);
  return () => events.removeListener(changed);
}

export async function rememberReview(identity: string, kind: CaptureSnapshot["scope"]["kind"],
  items: CaptureReviewedAction[], removed: CaptureReviewedAction[], selected: string | null) {
  if (!chrome.storage?.session) throw new Error("Session storage unavailable");
  const fields = ({ source, ...selection }: CaptureReviewedAction) => selection;
  const review = validateCaptureRetakeReview({
    title: "", summary: "", actions: items.map(fields), excluded: removed.map(fields), selectedActionId: selected,
  }, kind);
  await chrome.storage?.session.set({ [key]: { identity, review } });
}

// Rejoin edits only after the worker has provided the complete authorized action list.
export async function restoreReview(capture: CaptureSnapshot, view: CaptureRetakeReviewView) {
  if (!capture.session || view.unresolved || capture.retake?.pending) return view;
  const saved = (await chrome.storage?.session?.get(key))?.[key];
  if (!saved || typeof saved !== "object" || !("identity" in saved) || !("review" in saved) || saved.identity !== reviewIdentity(capture)) return view;
  const review = validateCaptureRetakeReview(saved.review, capture.scope.kind);
  const sources = new Map([...view.items, ...view.removed].map(row => [row.actionId, row.source]));
  const rows = [...review.actions, ...review.excluded];
  if (rows.length !== sources.size || rows.some(row => !sources.has(row.actionId))) return view;
  const join = (row: typeof rows[number]) => ({ ...row, source: sources.get(row.actionId)! });
  return { ...view, items: review.actions.map(join), removed: review.excluded.map(join), selected: review.selectedActionId };
}
