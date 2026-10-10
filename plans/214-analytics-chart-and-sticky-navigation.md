# Analytics chart and sticky navigation

User-approved UI changes: daily public views use Apache ECharts, with the data table available in a disclosure; metric definitions move into a collapsed disclosure; authenticated compact header and desktop rail remain visible while scrolling.

The shared chart uses modular SVG ECharts imports, nearest Organization tokens and font pair, resize observation, reduced motion, and keyboard inspection of dates/counts. Zero views are distinguished from unavailable or loading data. Chart loading/render failure keeps the data table available. Content drilldown semantics and server analytics calculations remain unchanged.

Neobrutalism and official shadcn chart primitives use Recharts. A shared ECharts component is appropriate because the user explicitly chose ECharts; control styling stays in packages/ui.

Verification: `bun run check` passed; the four Project analytics controller tests passed (20 assertions). The real zero-view Project page was checked on a temporary local server: both disclosures, keyboard date/count inspection, chart placement and sticky desktop header/rail passed, with no browser errors. Synthetic populated and single-day charts were checked, along with live switches through all six themes. Because the browser viewport override did not apply to the background tab, narrow and short-height checks used local fixtures rendering the actual shared shell and chart: 389px mobile header/keyboard chart/no horizontal overflow; 998px by 360px desktop rail scrolling; collapsed labels aligned with their buttons and 44px targets fit without horizontal rail overflow. Native chart-import failure and reduced-motion preference were not separately simulated. The fixtures, test tabs and temporary server were cleaned up; port 4000 was left untouched.

Follow-up simplification: removed the visible table disclosure and chart instruction. The native daily-count table is visually hidden for screen readers; keyboard selection still exposes exact daily values. “About these metrics” now contains three short paragraphs explaining visits, completion and current status filters, without the highlighted technical note or duplicate totals. Chart failure copy no longer directs users to a visible table.

Follow-up verification: `bun run check` passed. The loaded Analytics page on temporary port 4001 had neither removed label, displayed the three concise paragraphs, and returned the last UTC day and count with End. No browser errors were captured. Port 4000 was left untouched.
