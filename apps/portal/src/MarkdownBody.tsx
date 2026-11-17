import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { draftBodyLink } from '@ossie/shared';
import './markdown-body.css';

// React treats these renderer functions as component identities. Keep them
// stable so caption measurements and parent updates preserve focused links.
const components: Components = {
  a: ({ href, children }) => href
    ? <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>
    : <span>{children}</span>,
  img: ({ alt }) => <span>{alt ?? ''}</span>,
  table: ({ children }) => <div className="markdown-table-scroll" tabIndex={0} role="region" aria-label="Table"><table>{children}</table></div>,
};

/** Authored prose cannot execute HTML or fetch images outside the media lifecycle. */
export function MarkdownBody({ source }: { source: string }) {
  return <div className="markdown-body"><Markdown remarkPlugins={[remarkGfm]} skipHtml
    urlTransform={value => { try { return draftBodyLink(value); } catch { return ''; } }}
    components={components}>{source}</Markdown></div>;
}
