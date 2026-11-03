import { MarkdownBody } from './MarkdownBody';
/** Guide instructions use the same Markdown view as Document and Demo bodies. */
export function DemoGuideBody({ body }: { body: string }) {
  return <div className="demo-guide-body"><MarkdownBody source={body || 'No body text.'} /></div>;
}
