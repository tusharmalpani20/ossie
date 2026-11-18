/** Decorative scenes share the surrounding illustration's palette and backdrop. */
const ink = 'var(--foreground)', surface = 'var(--surface)', main = 'var(--main)';
const soft = 'var(--secondary-background)', accent = 'var(--eyebrow)', onMain = 'var(--main-foreground)';

export function AgentConnectionsEmptyScene() {
  return <g strokeLinecap="round" strokeLinejoin="round">
    {/* The workspace and assistant sit on either end of the same connection. */}
    <g transform="rotate(-8 55 62)">
      <rect x="26" y="33" width="63" height="57" rx="8" fill={ink} />
      <rect x="23" y="29" width="63" height="57" rx="8" fill={surface} stroke={ink} strokeWidth="2.5" />
      <path d="M24 43h61" stroke={ink} strokeWidth="2" />
      <path d="M32 36h.1m6 0h.1m6 0h.1" stroke={main} strokeWidth="3" />
      <path d="M33 54h13l4 4h22v17H33z" fill={accent} stroke={ink} strokeWidth="2" />
      <path d="M40 65h19" stroke={ink} strokeWidth="2" />
    </g>
    <g transform="rotate(8 123 62)">
      <path d="M124 37V26" stroke={ink} strokeWidth="2.5" />
      <circle cx="124" cy="24" r="4" fill={accent} stroke={ink} strokeWidth="2" />
      <rect x="97" y="41" width="59" height="48" rx="13" fill={ink} />
      <rect x="94" y="37" width="59" height="48" rx="13" fill={main} stroke={ink} strokeWidth="2.5" />
      <rect x="102" y="47" width="43" height="27" rx="8" fill={surface} stroke={ink} strokeWidth="2" />
      <path d="M114 56v4m17-4v4m-13 4q5 4 10 0" stroke={ink} strokeWidth="2.5" />
    </g>
    <path d="M56 90v5a12 12 0 0 0 12 12h42a12 12 0 0 0 12-12v-5" stroke={ink} strokeWidth="5" />
    <path d="M56 90v5a12 12 0 0 0 12 12h42a12 12 0 0 0 12-12v-5" stroke={main} strokeWidth="2" />
    <rect x="82" y="100" width="16" height="13" rx="4" fill={accent} stroke={ink} strokeWidth="2" />
    <path d="M87 106h6M95 22v10m-5-5h10m52 68v8m-4-4h8" stroke={main} strokeWidth="2" />
  </g>;
}

export function DocumentEmptyScene() {
  return <g strokeLinecap="round" strokeLinejoin="round">
    <g transform="rotate(-10 77 68)">
      <rect x="36" y="28" width="75" height="80" rx="7" fill={ink} />
      <rect x="32" y="24" width="75" height="80" rx="7" fill={main} stroke={ink} strokeWidth="2.5" />
      <path d="M45 37h30M45 44h19" stroke={onMain} strokeWidth="2.5" />
    </g>
    <rect x="57" y="27" width="76" height="80" rx="7" fill={ink} />
    <rect x="53" y="23" width="76" height="80" rx="7" fill={surface} stroke={ink} strokeWidth="2.5" />
    <path d="M66 36h39" stroke={main} strokeWidth="5" />
    <g fill={main} stroke={ink} strokeWidth="1.5">
      <rect x="64" y="49" width="12" height="12" rx="3" />
      <rect x="64" y="69" width="12" height="12" rx="3" />
    </g>
    <g stroke={onMain} strokeWidth="1.5"><path d="M70 52v6M68 54l2-2M68 73c0-3 5-3 5 0l-5 5h5" /></g>
    <path d="M84 52h31M84 59h22M84 72h29" stroke={ink} strokeWidth="2" />
    <path className="empty-scene-write" d="M84 79h21" stroke={main} strokeWidth="2.5" />
    <g className="empty-scene-pencil">
      <path d="m106 88 30-44 10 7-30 44-14 7z" fill={accent} stroke={ink} strokeWidth="2.5" />
      <path d="m136 44 4-6a6 6 0 0 1 10 7l-4 6z" fill={main} stroke={ink} strokeWidth="2" />
      <path d="m106 88 10 7-14 7z" fill={surface} stroke={ink} strokeWidth="2" />
      <path d="m102 102 3-8 4 3z" fill={ink} />
      <path d="m134 48 6 4" stroke={ink} strokeWidth="2" />
    </g>
    <path d="M23 62v10M18 67h10M146 88v8M142 92h8" stroke={main} strokeWidth="2" />
  </g>;
}

export function DemoEmptyScene() {
  return <g strokeLinecap="round" strokeLinejoin="round">
    <rect x="30" y="31" width="121" height="77" rx="8" fill={ink} />
    <rect x="25" y="26" width="121" height="77" rx="8" fill={surface} stroke={ink} strokeWidth="2.5" />
    <path d="M25 43h121" stroke={ink} strokeWidth="2" />
    <g fill={main}><circle cx="35" cy="35" r="2" /><circle cx="43" cy="35" r="2" /><circle cx="51" cy="35" r="2" /></g>
    <rect x="36" y="53" width="30" height="36" rx="4" fill={soft} stroke={ink} strokeWidth="1.5" />
    <path d="M43 62h16M43 68h10M43 77h16" stroke={main} strokeWidth="2" />
    <path d="M80 62h39v25" stroke={main} strokeWidth="2.5" strokeDasharray="3 5" />
    <circle className="empty-scene-hotspot" cx="80" cy="62" r="12" fill={soft} stroke={main} strokeWidth="2" />
    <circle cx="80" cy="62" r="5" fill={main} />
    <rect x="108" y="78" width="22" height="15" rx="4" fill={accent} stroke={ink} strokeWidth="2" />
    <path d="m117 82 6 4-6 4z" fill={ink} />
    <g className="empty-scene-cursor">
      <path d="m86 69 6 27 7-8 10-1z" fill={main} stroke={ink} strokeWidth="2.5" />
      <path d="m99 88 7 11" stroke={ink} strokeWidth="3" />
      <path d="m99 88 7 11" stroke={onMain} strokeWidth="1.2" />
    </g>
    <path d="M18 51h-5M150 61h9M154 57v8M129 16l-3 5" stroke={main} strokeWidth="2" />
  </g>;
}

export function MediaEmptyScene() {
  return <g strokeLinecap="round" strokeLinejoin="round">
    <g transform="rotate(-9 69 70)">
      <rect x="27" y="37" width="91" height="66" rx="7" fill={ink} />
      <rect x="23" y="33" width="91" height="66" rx="7" fill={main} stroke={ink} strokeWidth="2.5" />
      <path d="M32 86 51 67l13 13 14-20 25 26" stroke={onMain} strokeWidth="3" />
    </g>
    <rect x="49" y="48" width="93" height="65" rx="7" fill={ink} />
    <rect x="45" y="44" width="93" height="65" rx="7" fill={surface} stroke={ink} strokeWidth="2.5" />
    <rect x="53" y="52" width="77" height="44" rx="3" fill={soft} />
    <path d="m56 89 18-19 15 14 12-12 26 23" stroke={main} strokeWidth="3" />
    <circle cx="71" cy="63" r="5" fill={accent} />
    <path d="M55 102h21M81 102h7" stroke={ink} strokeWidth="2" />
    <g className="empty-scene-photo">
      <rect x="106" y="21" width="45" height="48" rx="5" fill={ink} />
      <rect x="102" y="17" width="45" height="48" rx="5" fill={accent} stroke={ink} strokeWidth="2.5" />
      <path d="M109 29v-5h6M134 24h6v5M109 52v6h6M134 58h6v-6" stroke={ink} strokeWidth="2" />
      <path d="m112 48 8-9 7 7 4-5 7 9" stroke={ink} strokeWidth="2" />
      <circle cx="129" cy="33" r="3" fill={surface} stroke={ink} strokeWidth="1.5" />
    </g>
    <path d="M18 65v10M13 70h10M150 86h9M155 81v10" stroke={main} strokeWidth="2" />
  </g>;
}

export function AnalyticsEmptyScene() {
  return <g strokeLinecap="round" strokeLinejoin="round">
    <rect x="61" y="30" width="96" height="73" rx="8" fill={ink} />
    <rect x="57" y="26" width="96" height="73" rx="8" fill={surface} stroke={ink} strokeWidth="2.5" />
    <path d="M57 42h96M69 34h20" stroke={ink} strokeWidth="2" />
    <path d="M70 53v33h68" stroke={ink} strokeWidth="2" />
    <path d="M80 79V67h12v12M102 79V59h12v20M124 79V51h12v28" stroke={main} strokeWidth="2" strokeDasharray="2 4" />
    <path d="M45 72h15q12 0 12 16v7q0 12 13 12h36" stroke={main} strokeWidth="2" strokeDasharray="3 5" />
    <circle className="empty-scene-signal" cx="91" cy="107" r="4" fill={accent} stroke={ink} strokeWidth="1.5" />
    <circle cx="37" cy="65" r="23" fill={ink} />
    <circle cx="33" cy="61" r="23" fill={main} stroke={ink} strokeWidth="2.5" />
    <g stroke={onMain} strokeWidth="3">
      <path d="m28 58-5 5a6 6 0 0 0 8 8l5-5M38 64l5-5a6 6 0 0 0-8-8l-5 5M28 66l10-10" />
    </g>
    <path d="M25 27v8M21 31h8M139 109h7M142 105v8" stroke={main} strokeWidth="2" />
  </g>;
}
