import { draftBodyLink } from "@ossie/shared";
import { Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import Heading from "@tiptap/extension-heading";
import HardBreak from "@tiptap/extension-hard-break";
import Bold from "@tiptap/extension-bold";
import Italic from "@tiptap/extension-italic";
import BulletList from "@tiptap/extension-bullet-list";
import OrderedList from "@tiptap/extension-ordered-list";
import ListItem from "@tiptap/extension-list-item";
import Link from "@tiptap/extension-link";

export function safeBodyLink(value: string): boolean {
  try {
    draftBodyLink(value);
    return true;
  } catch {
    return false;
  }
}
// Defaults are part of the persisted XML grammar, not only the rendered HTML.
const BodyHeading = Heading.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      level: { default: 2, rendered: false },
    };
  },
}).configure({ levels: [2, 3] });
const BodyOrderedList = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      start: {
        default: 1,
        parseHTML: (element) => {
          const value = Number(element.getAttribute("start") ?? 1);
          return Number.isInteger(value) && value >= 1 && value <= 1000000
            ? value
            : 1;
        },
        renderHTML: (attributes) =>
          attributes.start === 1 ? {} : { start: attributes.start },
      },
      type: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
    };
  },
});
const BodyLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      target: { default: "_blank", parseHTML: () => "_blank" },
      rel: {
        default: "noopener noreferrer nofollow",
        parseHTML: () => "noopener noreferrer nofollow",
      },
      class: { default: null, parseHTML: () => null },
      title: { default: null, parseHTML: () => null },
    };
  },
});
/** One shared plain-text source node; Markdown parsing is presentation only. */
const MarkdownSource = Node.create({
  name: 'markdown', priority: 1000, group: 'block', content: 'text*', marks: '', code: true,
  whitespace: 'pre', defining: true,
  parseHTML: () => [{ tag: 'pre[data-markdown-source]' }],
  renderHTML: () => ['pre', { 'data-markdown-source': '', class: 'markdown-source' }, ['code', {}, 0]],
});
export function documentBodyExtensions() {
  return [
    Document,
    MarkdownSource,
    Paragraph,
    Text,
    BodyHeading,
    HardBreak,
    Bold,
    Italic,
    BulletList,
    BodyOrderedList,
    ListItem,
    BodyLink.configure({
      openOnClick: false,
      autolink: false,
      linkOnPaste: false,
      protocols: ["http", "https"],
      isAllowedUri: (value) => safeBodyLink(value),
      HTMLAttributes: {
        target: "_blank",
        rel: "noopener noreferrer nofollow",
        class: null,
      },
    }),
  ];
}
