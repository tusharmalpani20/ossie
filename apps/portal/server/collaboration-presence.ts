type Identity = { user_id: string; name: string };
type PositionId = { client: number; clock: number };
const colors = ["#5b21b6", "#0e7490", "#be185d", "#a16207"] as const;
function invalid(): never { throw new Error("This Draft presence is invalid."); }
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).some(key => !keys.includes(key))) return invalid();
  return value as Record<string, unknown>;
}
function positionId(value: unknown): PositionId {
  const id = object(value, ["client", "clock"]);
  if (Object.keys(id).length !== 2 || typeof id.client !== "number" || !Number.isInteger(id.client)
    || id.client < 0 || id.client > 0xffffffff || typeof id.clock !== "number"
    || !Number.isSafeInteger(id.clock) || id.clock < 0) return invalid();
  return { client: id.client, clock: id.clock };
}
function relativePosition(value: unknown) {
  const position = object(value, ["type", "tname", "item", "assoc"]);
  // Rich bodies are nested fragments; root-name positions cannot identify one.
  if (position.tname != null) return invalid();
  const assoc = position.assoc === undefined ? 0 : position.assoc;
  if (assoc !== -1 && assoc !== 0 && assoc !== 1) return invalid();
  return { type: positionId(position.type), item: position.item == null ? null : positionId(position.item), assoc };
}
export function draftCursor(value: unknown) {
  if (value == null) return null;
  const cursor = object(value, ["anchor", "head"]);
  if (Object.keys(cursor).length !== 2) return invalid();
  return { anchor: relativePosition(cursor.anchor), head: relativePosition(cursor.head) };
}
export function presenceColor(userId: string): string {
  let hash = 2166136261;
  for (const character of userId) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return colors[hash % colors.length]!;
}
/** Only bounded cursor pointers survive; user identity and styling are server-owned. */
export function stampDraftPresence(state: Record<string, unknown>, actor: Identity) {
  const field = state.field;
  if (field != null && (typeof field !== "string" || field.length > 160 || !/^[a-zA-Z0-9:._-]+$/.test(field))) return invalid();
  return {
    user: { id: actor.user_id, name: actor.name, color: presenceColor(actor.user_id) },
    field: field || null,
    cursor: draftCursor(state.cursor),
  };
}
