import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { draftBodyLink } from '@ossie/shared';
import './markdown-body.css';

/** Authored prose cannot execute HTML or fetch images outside the media lifecycle. */
export function MarkdownBody({ source }: { source: string }) {
  return <div className="markdown-body"><Markdown remarkPlugins={[remarkGfm]} skipHtml
    urlTransform={value => { try { return draftBodyLink(value); } catch { return ''; } }}
    components={{
      a: ({ href, children }) => href
        ? <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>
        : <span>{children}</span>,
      img: ({ alt }) => <span>{alt ?? ''}</span>,
      table: ({ children }) => <div className="markdown-table-scroll" tabIndex={0} role="region" aria-label="Table"><table>{children}</table></div>,
    }}>{source}</Markdown></div>;
}
