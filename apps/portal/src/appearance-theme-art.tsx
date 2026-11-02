import type { AppearancePresetId } from '@ossie/shared';

/** Local decorative artwork: each theme has its own motif, using only theme tokens. */
export function AppearanceThemeArt({ preset }: { preset: AppearancePresetId }) {
  const ink = 'var(--foreground)', main = 'var(--main)', soft = 'var(--secondary-background)', accent = 'var(--eyebrow)';
  return <svg className="appearance-theme-art" viewBox="0 0 180 80" fill="none" aria-hidden="true" focusable="false">
    {preset === 'ossie-pop' ? <>
      <rect x="24" y="24" width="80" height="47" rx="8" fill={ink}/><rect x="19" y="19" width="80" height="47" rx="8" fill={main} stroke={ink} strokeWidth="2"/>
      <rect x="76" y="9" width="80" height="47" rx="8" fill="var(--surface)" stroke={ink} strokeWidth="2"/>
      <path d="M89 24h51M89 33h36" stroke={ink} strokeWidth="3" strokeLinecap="round"/><circle cx="150" cy="59" r="13" fill={accent} stroke={ink} strokeWidth="2"/>
    </> : preset === 'confetti' ? <>
      <path d="m24 18 48-6 7 53-48 6z" fill={main} stroke={ink} strokeWidth="2"/><circle cx="112" cy="39" r="27" fill={accent} stroke={ink} strokeWidth="2"/>
      <path d="m131 64 20-43 17 44z" fill={soft} stroke={ink} strokeWidth="2"/><path d="m44 30 7 9 12-13M14 48l-5 8M85 7l6 7M161 8l-3 9" stroke={ink} strokeWidth="3" strokeLinecap="round"/>
    </> : preset === 'midnight-signal' ? <>
      <path d="M16 19h148M16 40h148M16 61h148M40 8v64M72 8v64M104 8v64M136 8v64" stroke={ink} strokeOpacity=".15"/>
      <path d="m20 57 25-20 25 8 33-29 23 15 34-12" stroke={main} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="103" cy="16" r="6" fill={accent}/><path d="M121 60h37M139 43v34" stroke={accent} strokeWidth="2"/>
    </> : preset === 'citrus-field' ? <>
      <circle cx="69" cy="40" r="30" fill={accent} stroke={ink} strokeWidth="2"/><path d="M69 10v60M39 40h60M48 19l42 42M48 61l42-42" stroke={ink} strokeWidth="2"/>
      <path d="M112 66c-11-29 2-53 40-55 2 37-12 56-40 55Z" fill={main} stroke={ink} strokeWidth="2"/><path d="m113 65 26-35" stroke="var(--main-foreground)" strokeWidth="2"/>
    </> : preset === 'atelier' ? <>
      <path d="M30 9h93l20 18v45H30z" fill="var(--surface)" stroke={ink}/><path d="M123 9v18h20M43 36h65M43 46h76M43 56h46" stroke={ink} strokeOpacity=".4"/>
      <path d="m55 25 65 33" stroke={main} strokeWidth="13" strokeLinecap="round"/><circle cx="145" cy="22" r="12" fill={accent}/>
    </> : <>
      <circle cx="127" cy="24" r="18" fill={accent}/><path d="M12 43c25-26 49 26 76 0s51 26 80 0M12 57c25-26 49 26 76 0s51 26 80 0M12 71c25-26 49 26 76 0s51 26 80 0" stroke={main} strokeWidth="2" strokeLinecap="round"/>
    </>}
  </svg>;
}
