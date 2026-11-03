import * as Y from "yjs";
import type { DraftBody, DraftBodyBlock, DraftBodyMark, DraftInline, DraftListItem, DraftParagraph } from "./draft-types";
import { invalidDraft } from "./draft-validation";

export const DRAFT_BODY_MAX_CHARACTERS = 100_000;
export const DRAFT_BODY_MAX_NODES = 2_000;
export const DRAFT_BODY_MAX_DEPTH = 12;
const malformedUtf16 = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
function plain(value: unknown, maximum: number): string {
  if (typeof value !== "string" || value.length > maximum || value.includes("\0") || malformedUtf16.test(value)) return invalidDraft();
  return value;
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return invalidDraft();
  return value as Record<string, unknown>;
}
function exact(value: Record<string, unknown>, keys: readonly string[]) {
  if (Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) invalidDraft();
}
export function draftBodyLink(value: unknown): string {
  const href = plain(value, 2048);
  if (!/^https?:\/\/[^/\\]/i.test(href) || href.includes("\\") || /[\u0000-\u0020\u007f]/.test(href)) return invalidDraft();
  try {
    const url = new URL(href);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return invalidDraft();
    return href;
  } catch { return invalidDraft(); }
}
function marks(value: unknown): DraftBodyMark[] {
  if (value === undefined) return [];
  const attributes = object(value);
  if (Object.keys(attributes).some(key => !["bold", "italic", "link"].includes(key))) return invalidDraft();
  const result: DraftBodyMark[] = [];
  for (const type of ["bold", "italic", "link"] as const) {
    if (!(type in attributes)) continue;
    const attrs = object(attributes[type]);
    if (type !== "link") { exact(attrs, []); result.push({ type }); continue; }
    if (!Object.hasOwn(attrs, "href") || Object.keys(attrs).some(key => !["href", "target", "rel", "class", "title"].includes(key))) return invalidDraft();
    if (Object.hasOwn(attrs, "target") && attrs.target !== "_blank" || Object.hasOwn(attrs, "rel") && attrs.rel !== "noopener noreferrer nofollow" || Object.hasOwn(attrs, "class") && attrs.class !== null || Object.hasOwn(attrs, "title") && attrs.title !== null) return invalidDraft();
    result.push({ type, attrs: { href: draftBodyLink(attrs.href), target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null } });
  }
  return result;
}

/** Published y-tiptap XML grammar, projected as safe typed JSON without HTML parsing. */
export function materializeDraftBody(value: unknown): DraftBody {
  if (!(value instanceof Y.XmlFragment) || value instanceof Y.XmlElement || !value.length) return invalidDraft();
  let nodes = 1, characters = 0;
  const count = (depth: number) => { if (++nodes > DRAFT_BODY_MAX_NODES || depth > DRAFT_BODY_MAX_DEPTH) invalidDraft(); };
  const inline = (parent: Y.XmlElement, depth: number): DraftInline[] => {
    const result: DraftInline[] = [];
    for (const child of parent.toArray()) {
      count(depth);
      if (child instanceof Y.XmlText) {
        exact(child.getAttributes(), []);
        const delta = child.toDelta();
        for (let index = 0; index < delta.length; index++) {
          if (index) count(depth);
          const part = object(delta[index]);
          if (Object.keys(part).some(key => !["insert", "attributes"].includes(key))) return invalidDraft();
          const text = plain(part.insert, DRAFT_BODY_MAX_CHARACTERS);
          characters += text.length;
          if (characters > DRAFT_BODY_MAX_CHARACTERS) return invalidDraft();
          const formatting = marks(part.attributes);
          if (text) result.push({ type: "text", text, ...(formatting.length ? { marks: formatting } : {}) });
        }
      } else if (child instanceof Y.XmlElement && child.nodeName === "hardBreak") {
        exact(child.getAttributes(), []);
        if (child.length) return invalidDraft();
        result.push({ type: "hardBreak" });
      } else return invalidDraft();
    }
    return result;
  };
  const parentFragment = value;
  const block = (value: unknown, depth: number): DraftBodyBlock => {
    count(depth);
    if (!(value instanceof Y.XmlElement)) return invalidDraft();
    const attrs = value.getAttributes() as Record<string, unknown>;
    if (value.nodeName === "markdown") {
      exact(attrs, []);
      // A Markdown body has one source, never a mixture of rich nodes and source.
      if (depth !== 1 || value.parent !== parentFragment || parentFragment.length !== 1) return invalidDraft();
      let text = "";
      // Concurrent first typing may create adjacent shared text children. They
      // form one literal source, just as adjacent inline text in legacy prose.
      for (const source of value.toArray()) {
        if (!(source instanceof Y.XmlText)) return invalidDraft();
        exact(source.getAttributes(), []);
        count(depth + 1);
        for (const part of source.toDelta()) {
          const entry = object(part); exact(entry, ["insert"]);
          const inserted = plain(entry.insert, DRAFT_BODY_MAX_CHARACTERS);
          characters += inserted.length;
          if (characters > DRAFT_BODY_MAX_CHARACTERS) return invalidDraft();
          text += inserted;
        }
      }
      return { type: "markdown", text };
    }
    if (value.nodeName === "paragraph") { exact(attrs, []); return { type: "paragraph", content: inline(value, depth + 1) }; }
    if (value.nodeName === "heading") {
      exact(attrs, ["level"]);
      if (attrs.level !== 2 && attrs.level !== 3) return invalidDraft();
      return { type: "heading", attrs: { level: attrs.level }, content: inline(value, depth + 1) };
    }
    if (value.nodeName !== "bulletList" && value.nodeName !== "orderedList") return invalidDraft();
    if (value.nodeName === "bulletList") exact(attrs, []);
    else {
      if (!Object.hasOwn(attrs, "start") || Object.keys(attrs).some(key => !["start", "type"].includes(key)) || Object.hasOwn(attrs, "type") && attrs.type !== null) return invalidDraft();
      if (!Number.isSafeInteger(attrs.start) || Number(attrs.start) < 1 || Number(attrs.start) > 1_000_000) return invalidDraft();
    }
    if (!value.length) return invalidDraft();
    const content = value.toArray().map(item => {
      count(depth + 1);
      if (!(item instanceof Y.XmlElement) || item.nodeName !== "listItem" || !item.length) return invalidDraft();
      exact(item.getAttributes(), []);
      const children = item.toArray();
      const first = block(children[0], depth + 2);
      if (first.type !== "paragraph") return invalidDraft();
      return { type: "listItem", content: [first as DraftParagraph, ...children.slice(1).map(child => block(child, depth + 2))] } satisfies DraftListItem;
    });
    return value.nodeName === "bulletList" ? { type: "bulletList", content } : { type: "orderedList", attrs: { start: Number(attrs.start) }, content };
  };
  return { type: "doc", content: value.toArray().map(value => block(value, 1)) };
}
