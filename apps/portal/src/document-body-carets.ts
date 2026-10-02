import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { DecorationSet } from "@tiptap/pm/view";
import { yCursorPlugin } from "@tiptap/y-tiptap";
import type { Awareness } from "y-protocols/awareness";

const cursorOwners = new WeakMap<Awareness, object>();
const fallbackColor = "#6C4DF6";
export function caretColor(user: { color?: unknown }): string {
  return typeof user.color === "string" && /^#[0-9a-f]{6}$/i.test(user.color)
    ? user.color
    : fallbackColor;
}
export function buildDocumentCaret(user: {
  name?: unknown;
  color?: unknown;
}): HTMLElement {
  const caret = document.createElement("span");
  caret.className = "document-collaborator-caret";
  caret.setAttribute("aria-hidden", "true");
  caret.style.borderColor = caretColor(user);
  const label = document.createElement("span");
  label.className = "document-collaborator-name";
  label.textContent =
    typeof user.name === "string" ? user.name.slice(0, 255) : "Editor";
  label.title = label.textContent;
  label.style.borderColor = caretColor(user);
  caret.append(
    document.createTextNode("\u2060"),
    label,
    document.createTextNode("\u2060"),
  );
  return caret;
}
export function documentSelection(user: { color?: unknown }) {
  return {
    class: "document-collaborator-selection",
    style: `background-color: ${caretColor(user)}33`,
  };
}
function identity(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const id = value as Record<string, unknown>;
  return (
    Object.keys(id).length === 2 &&
    Number.isInteger(id.client) &&
    Number(id.client) >= 0 &&
    Number(id.client) <= 0xffffffff &&
    Number.isSafeInteger(id.clock) &&
    Number(id.clock) >= 0
  );
}
function position(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const point = value as Record<string, unknown>;
  return (
    Object.keys(point).every((key) =>
      ["type", "item", "assoc", "tname"].includes(key),
    ) &&
    identity(point.type) &&
    (point.item == null || identity(point.item)) &&
    point.tname == null &&
    [-1, 0, 1].includes(Number(point.assoc)) &&
    typeof point.assoc === "number"
  );
}
export function sameBodyCaret(
  ownId: number,
  remoteId: number,
  state: unknown,
  blockId: string,
  enabled: boolean,
): boolean {
  if (
    !enabled ||
    ownId === remoteId ||
    !state ||
    typeof state !== "object" ||
    Array.isArray(state)
  )
    return false;
  const value = state as Record<string, unknown>,
    user = value.user as { id?: unknown; name?: unknown } | undefined;
  const cursor = value.cursor as Record<string, unknown> | undefined;
  return (
    value.field === `body:${blockId}` &&
    typeof user?.id === "string" &&
    typeof user.name === "string" &&
    !!cursor &&
    typeof cursor === "object" &&
    !Array.isArray(cursor) &&
    Object.keys(cursor).length === 2 &&
    position(cursor.anchor) &&
    position(cursor.head)
  );
}
export function caretLabelOffset(
  label: { left: number; right: number },
  body: { left: number; right: number },
): number {
  if (label.right > body.right) return body.right - label.right;
  if (label.left < body.left) return body.left - label.left;
  return 0;
}
function clampCaretLabels(dom: HTMLElement) {
  if (typeof dom.querySelectorAll !== "function") return;
  const bounds = dom.getBoundingClientRect();
  for (const label of dom.querySelectorAll<HTMLElement>(
    ".document-collaborator-name",
  )) {
    label.style.transform = "";
    const offset = caretLabelOffset(label.getBoundingClientRect(), {
      left: bounds.left + 4,
      right: bounds.right - 4,
    });
    if (offset) label.style.transform = `translateX(${offset}px)`;
  }
}
/** Reuse published lifecycle cleanup; gate focus as well as remote decorations. */
export function documentCaretPlugin(
  awareness: Awareness,
  blockId: string,
  enabled: () => boolean,
) {
  const options = {
    awarenessStateFilter: (own: number, remote: number, state: unknown) =>
      sameBodyCaret(own, remote, state, blockId, enabled()),
    cursorBuilder: buildDocumentCaret,
    selectionBuilder: documentSelection,
  };
  const original = yCursorPlugin(awareness, options);
  return new Plugin({
    ...original.spec,
    props: {
      ...original.spec.props,
      decorations: (state) =>
        enabled()
          ? (original.spec.props?.decorations?.(state) ?? null)
          : DecorationSet.empty,
    },
    view(view) {
      // Delayed teardown must not clear a newer view, even after A → B → A.
      // Ownership is local to this mounted view and never enters awareness.
      const owner = {};
      const scoped = new Proxy(awareness, {
        get(target, key) {
          if (key === "setLocalStateField")
            return (field: string, value: unknown) => {
              if (field === "cursor") {
                if (target.getLocalState()?.field !== `body:${blockId}`) return;
                const current = cursorOwners.get(target);
                if (value == null) {
                  if (current && current !== owner) return;
                  cursorOwners.delete(target);
                } else cursorOwners.set(target, owner);
              }
              target.setLocalStateField(field, value);
            };
          const value = Reflect.get(target, key, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
      // Published focus handlers otherwise publish cursors while offline. The
      // proxy leaves its named DOM/awareness listeners and teardown intact.
      const gated = new Proxy(view, {
        get(target, key) {
          if (key === "hasFocus") return () => enabled() && target.hasFocus();
          const value = Reflect.get(target, key, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
      const borrowed = yCursorPlugin(scoped, options).spec.view?.(gated);
      let frame: number | null = null;
      const schedule = () => {
        if (typeof requestAnimationFrame === "undefined") return;
        if (frame !== null) cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          frame = null;
          clampCaretLabels(view.dom);
        });
      };
      const resize =
        typeof ResizeObserver === "undefined"
          ? null
          : new ResizeObserver(schedule);
      resize?.observe(view.dom);
      schedule();
      return {
        update(next, previous) {
          borrowed?.update?.(gated, previous);
          if (!enabled() && awareness.getLocalState()?.cursor != null)
            scoped.setLocalStateField("cursor", null);
          schedule();
        },
        destroy() {
          resize?.disconnect();
          if (frame !== null) cancelAnimationFrame(frame);
          borrowed?.destroy?.();
        },
      };
    },
  });
}
export function documentCarets(
  awareness: Awareness,
  blockId: string,
  enabled: () => boolean,
) {
  return Extension.create({
    name: "ossieDocumentCarets",
    addProseMirrorPlugins() {
      return [documentCaretPlugin(awareness, blockId, enabled)];
    },
  });
}
