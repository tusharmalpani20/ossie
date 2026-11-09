/** Small, theme-colored action marks drawn for Ossie controls. */
/** Two spaced numbered rows keep the Chapter-order action legible at icon size. */
export function ChapterOrderIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
    <path d="M10 8h10M10 17h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="m3 6 1.5-1v6M3 11h3M2.8 15c0-2.5 3.7-2.5 3.7 0 0 1-3.5 4-3.5 4h3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

/** A small board with two lanes represents a Project's shared work. */
export function ProjectsIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
    <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
    <path d="M3 9h18M12 9v11M6.5 12.5h2M15.5 12.5h2M6.5 16h2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>;
}

export function CreateProjectIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
    <path d="M11 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6M3 9h8M11 9v11M6.5 13h1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M18 2v7M14.5 5.5h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

export function SearchActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
    <circle cx="10.5" cy="10.5" r="6" stroke="currentColor" strokeWidth="1.8" />
    <path d="m15 15 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>;
}

/** A blank authored page or Demo window with an explicit create mark. */
export function CreateContentIcon({ kind }: { kind: 'document' | 'demo' }) {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 22, height: 22 }} aria-hidden="true" focusable="false">
    {kind === 'document' ? <>
      <path d="M13 3H5v18h14V9zM13 3v6h6M8 12h5M8 16h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </> : <>
      <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="m8 9 6 3-6 3z" fill="currentColor" />
    </>}
    <circle cx="18" cy="18" r="5" fill="var(--main)" />
    <path d="M18 15v6M15 18h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>;
}

export function RefreshAnalyticsIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
    <path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function MetricInfoIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 18, height: 18 }} aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 11v6M12 7v.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>;
}

export function DeleteActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 22, height: 22 }} aria-hidden="true" focusable="false">
    <path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
export function DuplicateActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" style={{ width: 22, height: 22 }} aria-hidden="true" focusable="false">
    <rect x="8" y="8" width="12" height="13" rx="2" stroke="currentColor" strokeWidth="1.8" />
    <path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3M14 12v5M11.5 14.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function BackActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false">
    <path d="M20 12H4m7-7-7 7 7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
export function AnalyticsActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false">
    <path d="M3 3v18h18M7 16v-5M12 16V7M17 16V4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
export function HistoryActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false">
    <path d="M4 9a8 8 0 1 1 0 6M4 4v5h5M12 7v5l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
export function EditActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false">
    <path d="m14 5 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14zM4 14l5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function ContentLibraryIcon({ kind }: { kind: 'document' | 'demo' }) {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false">
    {kind === 'document' ? <path d="M13 3H5v18h14V9zM13 3v6h6M8 12h8M8 16h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /> : <>
      <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="m9 8 7 4-7 4z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </>}
  </svg>;
}

export function PreviewActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
  </svg>;
}
export function UndoActionIcon({ redo = false }: { redo?: boolean }) {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false">
    <g transform={redo ? 'translate(24 0) scale(-1 1)' : undefined}><path d="m8 4-5 5 5 5M3 9h10a7 7 0 0 1 0 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></g>
  </svg>;
}
export function RedoActionIcon() { return <UndoActionIcon redo />; }
export function DocumentSettingsActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 21H4V3h10l5 5v3M14 3v5h5M7 8h3M7 12h4M7 16h3" />
    <circle cx="17" cy="17" r="3" /><path d="M17 12v2M17 20v2M12 17h2M20 17h2M13.5 13.5l1.4 1.4M19.1 19.1l1.4 1.4M13.5 20.5l1.4-1.4M19.1 14.9l1.4-1.4" />
  </svg>;
}
export function PublishActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6" />
  </svg>;
}
export function ShareActionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true" focusable="false" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="5" cy="12" r="3" /><circle cx="19" cy="5" r="3" /><circle cx="19" cy="19" r="3" /><path d="m8 10.5 8-4M8 13.5l8 4" />
  </svg>;
}

export function SaveChangesActionIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M4 3h13l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8M13 5v2" />
  </svg>;
}
export function CancelChangesActionIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18" /></svg>;
}

export function DownloadActionIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
  </svg>;
}

/** File-format marks share the same page silhouette and inherit theme colors. */
export function DownloadFormatIcon({ format }: { format: 'pdf' | 'html' | 'markdown' }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M14 2H4v20h16V8zM14 2v6h6" />
    {format === 'pdf' ? <text x="5.5" y="17" fill="currentColor" stroke="none" fontSize="6.5" fontWeight="800" fontFamily="sans-serif">PDF</text>
      : format === 'html' ? <path d="m9 12-3 3 3 3m6-6 3 3-3 3m-3-7-1 10" />
      : <path d="M6 18v-6l3 3 3-3v6m4-6v6m-2-2 2 2 2-2" />}
  </svg>;
}
