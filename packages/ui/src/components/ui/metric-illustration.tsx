/** Decorative metric art; the adjacent heading supplies its accessible name. */
export function MetricIllustration({ kind }: { kind: 'views' | 'completion' | 'links' }) {
  return <svg viewBox="0 0 180 132" fill="none" aria-hidden="true" focusable="false">
    <rect x="8" y="8" width="164" height="116" rx="22" fill="var(--secondary-background)" />
    <circle cx="148" cy="31" r="10" fill="var(--eyebrow)" />
    <path d="M30 112h120" stroke="var(--foreground)" strokeOpacity=".28" strokeWidth="2" strokeLinecap="round" />
    {kind === 'views' && <>
      <path d="M29 66s24-33 61-33 61 33 61 33-24 33-61 33-61-33-61-33Z" fill="var(--surface)" stroke="var(--foreground)" strokeWidth="3" />
      <circle cx="90" cy="66" r="23" fill="var(--main)" stroke="var(--foreground)" strokeWidth="3" />
      <circle cx="90" cy="66" r="10" fill="var(--main-foreground)" />
      <circle cx="98" cy="58" r="5" fill="var(--surface)" />
    </>}
    {kind === 'completion' && <>
      <path d="M38 92V66h36V40h39" stroke="var(--main)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="38" cy="92" r="9" fill="var(--surface)" stroke="var(--foreground)" strokeWidth="3" />
      <circle cx="74" cy="66" r="9" fill="var(--eyebrow)" stroke="var(--foreground)" strokeWidth="3" />
      <circle cx="122" cy="40" r="24" fill="var(--main)" stroke="var(--foreground)" strokeWidth="3" />
      <path d="m110 40 8 8 16-17" stroke="var(--main-foreground)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </>}
    {kind === 'links' && <>
      <path d="M78 53 67 64a17 17 0 0 0 24 24l13-13M102 80l11-11a17 17 0 0 0-24-24L76 58" stroke="var(--main)" strokeWidth="10" strokeLinecap="round" />
      <path d="m79 74 22-22" stroke="var(--foreground)" strokeWidth="3" strokeLinecap="round" />
    </>}
  </svg>;
}
