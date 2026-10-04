export type DemoLinkAnalyticsEvent =
  | { kind: "view"; visitKey: string }
  | { kind: "reached"; visitKey: string; screenId: string }
  | { kind: "finish"; visitKey: string; screenId: string; guideId: string };

const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/** Finish records only a target identity; the server verifies its saved action.
 * No event accepts caller-declared completion, user text or visitor identity. */
export function validateDemoLinkAnalyticsEvent(value: unknown): DemoLinkAnalyticsEvent | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const event = value as Record<string, unknown>;
  const keys = event.kind === "view" ? ["kind", "visitKey"]
    : event.kind === "reached" ? ["kind", "visitKey", "screenId"]
    : event.kind === "finish" ? ["kind", "visitKey", "screenId", "guideId"] : null;
  if (!keys || Object.keys(event).length !== keys.length || Object.keys(event).some(key => !keys.includes(key)) ||
    typeof event.visitKey !== "string" || !/^[0-9a-f]{64}$/.test(event.visitKey)) return null;
  if (event.kind === "view") return { kind: "view", visitKey: event.visitKey };
  if (typeof event.screenId !== "string" || !id.test(event.screenId)) return null;
  if (event.kind === "reached") return { kind: "reached", visitKey: event.visitKey, screenId: event.screenId };
  return typeof event.guideId === "string" && id.test(event.guideId)
    ? { kind: "finish", visitKey: event.visitKey, screenId: event.screenId, guideId: event.guideId } : null;
}
