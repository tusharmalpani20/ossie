import type { AppearancePresetId } from '@ossie/shared';

/** Local decorative artwork: each theme has its own motif, using only theme tokens. */
export function AppearanceThemeArt({ preset }: { preset: AppearancePresetId }) {
  const ink = 'var(--foreground)', main = 'var(--main)', soft = 'var(--secondary-background)';
  const accent = 'var(--highlight)', paper = 'var(--surface)', onMain = 'var(--main-foreground)';
  return <svg className="appearance-theme-art" viewBox="0 0 180 80" fill="none" aria-hidden="true" focusable="false">
    {preset === 'ossie-pop' ? <>
      <circle cx="145" cy="23" r="18" fill={accent}/>
      <path d="M22 27a6 6 0 0 1 6-6h28l10 10h57a6 6 0 0 1 6 6v29a6 6 0 0 1-6 6H28a6 6 0 0 1-6-6Z" fill={main}/>
      <path d="M72 8h49l19 18v28a6 6 0 0 1-6 6H72a6 6 0 0 1-6-6V14a6 6 0 0 1 6-6Z" fill={paper} stroke={ink} strokeWidth="1.5"/>
      <path d="M121 8v18h19" fill={soft} stroke={ink} strokeWidth="1.5" strokeLinejoin="round"/>
      <path d="M80 35h42M80 44h29" stroke={main} strokeWidth="3" strokeLinecap="round"/>
      <circle cx="145" cy="61" r="8" fill={accent}/><path d="M29 50v13a3 3 0 0 0 3 3h21" stroke={onMain} strokeWidth="1.5" strokeLinecap="round"/>
    </> : preset === 'confetti' ? <>
      <path d="M19 61c17-28 45-40 74-32 25 7 41 27 68 18v25H19Z" fill={accent}/>
      <circle cx="74" cy="39" r="29" fill={main}/>
      <path d="M47 39a27 27 0 0 0 54 0Z" fill={soft}/>
      <path d="M55 40a19 19 0 0 0 38 0M74 40v17M62 40l5 14M86 40l-5 14" stroke={main} strokeWidth="2" strokeLinecap="round"/>
      <path d="M110 28c0-17 15-24 28-19-2 17-15 24-28 19Z" fill={main}/>
      <path d="m112 27 17-12" stroke={onMain} strokeWidth="1.5" strokeLinecap="round"/>
      <circle cx="138" cy="55" r="8" fill={main}/><circle cx="32" cy="24" r="5" fill={accent}/>
    </> : preset === 'midnight-signal' ? <>
      <ellipse cx="91" cy="42" rx="65" ry="22" transform="rotate(-16 91 42)" stroke={main} strokeOpacity=".45"/>
      <ellipse cx="91" cy="42" rx="45" ry="33" transform="rotate(24 91 42)" stroke={main} strokeOpacity=".3"/>
      <circle cx="92" cy="41" r="22" fill={main}/>
      <path d="M103 22a22 22 0 0 1-28 30 22 22 0 0 0 28-30Z" fill={accent}/>
      <path d="M28 53c21 7 48 6 74-1 23-7 41-17 49-28" stroke={main} strokeWidth="1.5" strokeLinecap="round"/>
      <circle cx="138" cy="21" r="6" fill={accent}/><circle cx="42" cy="64" r="3" fill={main}/>
      <path d="M39 14v8M35 18h8M151 56v6M148 59h6" stroke={accent} strokeWidth="1.5" strokeLinecap="round"/>
    </> : preset === 'citrus-field' ? <>
      <circle cx="119" cy="37" r="29" fill={accent}/>
      <path d="M78 68c-28 1-44-15-43-38 25-1 44 13 43 38ZM83 48C78 23 93 9 115 8c5 22-8 39-32 40Z" fill={main}/>
      <path d="M84 66c-2-24 12-36 34-34 1 24-13 37-34 34Z" fill={main}/>
      <path d="M83 72V45M83 63 51 41M83 48l20-26M84 66l23-24" stroke={ink} strokeWidth="1.5" strokeLinecap="round"/>
      <path d="m52 42 17 13M103 22 88 42M106 43 91 59" stroke={onMain} strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M31 72h112" stroke={ink} strokeOpacity=".3" strokeLinecap="round"/>
    </> : preset === 'atelier' ? <>
      <circle cx="133" cy="27" r="22" fill={accent}/>
      <path d="m35 14 83-6 5 62-83 6Z" fill={soft} stroke={ink} strokeWidth="1"/>
      <path d="M47 8h62l13 13v45H47Z" fill={paper} stroke={main}/>
      <path d="M109 8v13h13M58 29h46M58 37h37M58 53h25" stroke={main} strokeOpacity=".45"/>
      <path d="m93 59 18-30 12 9-23 26-11 3Z" fill={main}/>
      <path d="m111 29 8-10 12 9-8 10M89 67l7-14" stroke={main} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="144" cy="64" r="7" fill={main}/>
    </> : <>
      <path d="M104 36a24 24 0 0 1 48 0Z" fill={accent}/>
      <path d="M17 39c27-18 48-14 73 1 22 13 46 14 73-3v34H17Z" fill={main}/>
      <path d="M17 50c27-18 48-14 73 1 22 13 46 14 73-3v23H17Z" fill={soft}/>
      <path d="M17 61c27-18 48-14 73 1 22 13 46 14 73-3" stroke={main} strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M27 16h23M22 23h17" stroke={main} strokeOpacity=".45" strokeWidth="1.5" strokeLinecap="round"/>
    </>}
  </svg>;
}
