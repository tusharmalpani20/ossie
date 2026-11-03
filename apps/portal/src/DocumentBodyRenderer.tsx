import { MarkdownBody } from "./MarkdownBody";
import type { ReactNode } from "react";
import type { DraftBody, DraftBodyBlock, DraftInline } from "@ossie/shared";
import { safeBodyLink } from "./document-body-schema";
function inline(node: DraftInline, key: number): ReactNode {
  if (node.type === "hardBreak") return <br key={key} />;
  let content: ReactNode = node.text;
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") content = <strong>{content}</strong>;
    if (mark.type === "italic") content = <em>{content}</em>;
    if (mark.type === "link" && safeBodyLink(mark.attrs.href))
      content = (
        <a
          href={mark.attrs.href}
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          {content}
        </a>
      );
  }
  return <span key={key}>{content}</span>;
}
function block(node: DraftBodyBlock, key: number): ReactNode {
  if (node.type === "markdown") return <MarkdownBody key={key} source={node.text} />;
  if (node.type === "paragraph")
    return <p key={key}>{node.content.map(inline)}</p>;
  if (node.type === "heading")
    return node.attrs.level === 2 ? (
      <h2 key={key}>{node.content.map(inline)}</h2>
    ) : (
      <h3 key={key}>{node.content.map(inline)}</h3>
    );
  const children = node.content.map((item, index) => (
    <li key={index}>{item.content.map(block)}</li>
  ));
  return node.type === "bulletList" ? (
    <ul key={key}>{children}</ul>
  ) : (
    <ol key={key} start={node.attrs.start}>
      {children}
    </ol>
  );
}
export function DocumentBodyRenderer({ body, lang }: { body: DraftBody; lang?: string }) {
  return <div className="document-saved-body" lang={lang}>{body.content.map(block)}</div>;
}
