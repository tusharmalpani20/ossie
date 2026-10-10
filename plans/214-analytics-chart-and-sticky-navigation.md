# Analytics chart and sticky navigation

User-approved UI changes: daily public views use Apache ECharts, with the data table available in a disclosure; metric definitions move into a collapsed disclosure; authenticated compact header and desktop rail remain visible while scrolling.

The shared chart uses modular SVG ECharts imports, nearest Organization tokens and font pair, resize observation, reduced motion, and keyboard inspection of dates/counts. Zero views are distinguished from unavailable or loading data. Chart loading/render failure keeps the data table available. Content drilldown semantics and server analytics calculations remain unchanged.

Neobrutalism and official shadcn chart primitives use Recharts. A shared ECharts component is appropriate because the user explicitly chose ECharts; control styling stays in packages/ui.

Verification: `bun run check` passed; the four Project analytics controller tests passed (20 assertions). The real zero-view Project page was checked on a temporary local server: both disclosures, keyboard date/count inspection, chart placement and sticky desktop header/rail passed, with no browser errors. Synthetic populated and single-day charts were checked, along with live switches through all six themes. Because the browser viewport override did not apply to the background tab, narrow and short-height checks used local fixtures rendering the actual shared shell and chart: 389px mobile header/keyboard chart/no horizontal overflow; 998px by 360px desktop rail scrolling; collapsed labels aligned with their buttons and 44px targets fit without horizontal rail overflow. Native chart-import failure and reduced-motion preference were not separately simulated. The fixtures, test tabs and temporary server were cleaned up; port 4000 was left untouched.

Follow-up simplification: removed the visible table disclosure and chart instruction. The native daily-count table is visually hidden for screen readers; keyboard selection still exposes exact daily values. “About these metrics” now contains three short paragraphs explaining visits, completion and current status filters, without the highlighted technical note or duplicate totals. Chart failure copy no longer directs users to a visible table.

Follow-up verification: `bun run check` passed. The loaded Analytics page on temporary port 4001 had neither removed label, displayed the three concise paragraphs, and returned the last UTC day and count with End. No browser errors were captured. Port 4000 was left untouched.

Card and layer follow-up: replaced the metrics disclosure with three compact themed cards (Views, Completion, Link status), stacking below 760px. The sticky desktop rail now has z-index 20, above page/chart content and below the header (30) and dialogs. `bun run check` passed; browser verification confirmed three desktop columns, stacked 390px cards with no horizontal overflow, and the collapsed Settings label covering the zero-view chart line cleanly. No browser errors were captured. Test tab/server were closed and port 4000 was untouched.

Illustration follow-up: each definition card now has a compact decorative SVG from packages/ui: an eye, a stepped path with checkmark, and linked rings. Artwork follows existing product art and semantic theme tokens. The grid adapts to available space without crowding card headings. `bun run check` passed; browser checks at desktop, 900px and 390px confirmed three/two/one columns respectively, no horizontal overflow, and no browser errors. Temporary server/tab closed; port 4000 unchanged.

Copy follow-up: shortened the illustrated cards to explain repeat visits, when a Document/Demo visit finishes, and which counts the status/date filters affect. Technical exclusions and longer rate wording were removed from these helper cards; analytics behavior is unchanged.

Short-copy verification: `bun run check` passed. Loaded card text was verified at desktop and 390px with no horizontal overflow or captured browser errors. The temporary server/tab were closed; port 4000 was untouched.
