/** Plain Guide instructions preserve line breaks without interpreting markup. */
export function DemoGuideBody({ body }: { body: string }) {
  return <p className="demo-guide-body">{body || "No body text."}</p>;
}
