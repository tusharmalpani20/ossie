import type { MarkdownFormat } from './document-markdown-format';

export const markdownTools: [MarkdownFormat, string][] = [
  ['paragraph', 'Paragraph'], ['heading1', 'Heading 1'], ['heading2', 'Heading 2'], ['heading3', 'Heading 3'],
  ['bold', 'Bold'], ['italic', 'Italic'], ['bullets', 'Bullet list'], ['numbers', 'Numbered list'],
  ['link', 'Link'], ['code', 'Inline code'], ['table', 'Insert table'],
];
export function MarkdownFormatIcon({ format }: { format: MarkdownFormat }) {
  const paths = {
    paragraph: <path d="M11 20V4h7M16 20V4M11 4H8a5 5 0 0 0 0 10h3" />,
    heading1: <><path d="M3 5v14M12 5v14M3 12h9M17 10l2-2v11M17 19h4" /></>,
    heading2: <><path d="M2 5v14M11 5v14M2 12h9M16 10c0-4 6-4 6 0 0 3-6 4-6 8h6" /></>,
    heading3: <><path d="M2 5v14M11 5v14M2 12h9M16 8c7-3 8 6 2 5 6-1 6 8-2 5" /></>,
    bold: <path d="M7 4h6a4 4 0 0 1 0 8H7V4Zm0 8h7a4 4 0 0 1 0 8H7v-8Z" />,
    italic: <path d="M10 4h8M6 20h8M14 4 10 20" />,
    bullets: <><path d="M9 6h12M9 12h12M9 18h12" />{[6,12,18].map(y => <circle key={y} cx="3" cy={y} r="1" fill="currentColor" />)}</>,
    numbers: <path d="M10 5h11M10 12h11M10 19h11M3 2h1v5M2.5 7h3M2.5 11c0-2 3-2 3-.5 0 1-3 2-3 3.5h3M2.5 17c3-1 4 2 1 2 3 0 2 3-1 2" />,
    link: <path d="m10 14 4-4M8 16l-1 1a3.5 3.5 0 0 1-5-5l5-5a3.5 3.5 0 0 1 5 0M16 8l1-1a3.5 3.5 0 0 1 5 5l-5 5a3.5 3.5 0 0 1-5 0" />,
    code: <path d="m7 6-5 6 5 6M17 6l5 6-5 6M14 3l-4 18" />,
    table: <><rect x="3" y="4" width="18" height="16" rx="1" /><path d="M3 10h18M3 15h18M10 4v16" /></>,
  };
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[format]}</svg>;
}
