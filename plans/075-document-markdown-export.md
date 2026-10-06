# Packaged Markdown Document export — slice075

## Literal URL follow-up

Source review found that CommonMark can decode entity-like text in generated
link destinations. A saved URL containing `&copy;` must retain those literal
characters after export, for both rich-body links and optional Step source links.
Add parser-based regressions using named, decimal, hexadecimal and nested entity
spellings, with exact original packaged media and unchanged input assertions.
Confirm the failure before escaping ampersands in destination syntax; keep saved
URLs unchanged. Run the affected renderer tests and required workspace check.
This is a serialization repair with no UI, schema, permission or deployment change.

The four regression cases failed before the fix because neither exported link
retained the literal target after actual CommonMark parsing. Destination escaping
now protects ampersands against entity decoding. Both body/source destinations,
unchanged renderer input and byte-identical packaged original media pass all four
cases. The complete Markdown renderer suite passes17tests/82assertions in
/tmp/ossie-markdown-literal-url-green-075.log; RED evidence is retained in
/tmp/ossie-markdown-literal-url-red-075.log. Required `bun run check` exits0 in
/tmp/ossie-markdown-literal-url-workspace-075.log with existing bundle-size warnings.
These are packaged-renderer/parser checks, not new browser or deployment proof.

Status: accepted locally on 2026-10-04. PDF remains required after this format. The whole new Ossie goal remains unchanged.

Add functional packaged Markdown to the existing Export tab and read-only source/preparation/download boundaries from slice074. Keep HTML working. Publication and Unpublished saved Draft authorization, exact source/theme fencing, immutable originals/claims, integrity receipt, bounded allocations/admission, cancellation/access clearing and explicit Download are shared rather than implemented in a parallel endpoint or job. No database migration, authoring/history/audit mutation or durable generated output.

The ZIP contains guide.md, local referenced media and usage instructions. Serialize all visible Sections/blocks and rich text as safe CommonMark, preserving Unicode, bold/italic, safe links, hard breaks, nested ordered/bullet lists, callout labels, alt/decorative treatment, Contents and optional source/caption output. Generated fixed Section anchors may use trusted static HTML; author text is escaped rather than executable HTML/Markdown destinations. Generated filenames/paths never use untrusted titles. Reference every included local image and reject unavailable/incomplete media rather than omit it.

Markdown has no responsive SVG overlay layer. Render cropped/annotated screenshot presentation as bounded raster derivatives from the exact verified source, respecting source coordinate geometry and mark order. Keep referenced original bytes alongside presentation derivatives and explain original-pixel retention. True Redaction uses its already selected derivative. Untreated animated GIF blocks remain byte-identical. Annotated/cropped animated screenshot presentations retain all frames/timing using lossless animated WebP rather than flattening to a still; instructions explain this format. Reuse existing image-frame orientation helpers without changing redaction behavior. Export-specific limits reserve peak image working bytes before allocating pixels, while rendered frame count and rendering deadline bound the complete archive. Defaults are 256 MiB peak working bytes, 1,000 rendered frames and 30 seconds; absolute configurable caps are 512 MiB, 10,000 frames and 120 seconds. Original input/output/admission limits remain shared. Theme colors apply to annotation presentation; Markdown reader typography/page appearance belongs to that reader, so do not claim bundled fonts or a themed Markdown page.

Use existing Sharp/fflate, shared crop/arrow geometry and centralized semantic theme tokens. Keep decoded work/output bounded before allocations, abort/timeout expensive rendering and check final session/Project authority after all renderer work. No outbound fetching, author SVG/HTML execution, media persistence or public file URL.

Before UI changes inspect actual desktop/narrow Doop Share/export chooser and ready/failure treatments again, plus existing shared controls. Offer HTML and Markdown as real formats only; PDF is not an enabled option until its renderer exists. Preserve source/options across format choice and Tabs while clearing prepared bytes on configuration change. State actual format/filename/bytes/source and explicit repeat Download. Show honest preparation, failure/review/retry, cancellation and permission loss. Markdown-specific descriptions distinguish editable Markdown/media from offline HTML/fonts/controls.

Write failing focused tests for Markdown escaping/structure/order, actual local image presentation/crop/mark order/animated timeline, exact original files, theme options and limits. Extend strict shared/client contracts and HTTP tests to both formats, preserving isolation/stale review/final authority/readonly invariants. Run affected tests and bun run check. Use disposable browser data for real desktop/narrow format choices, explicit downloads, extracted Markdown rendering and image fidelity, keyboard, cancellation/retry and scope loss. Check exact source/media baseline and clean up temporary schemas/storage/browsers. Record actual evidence and limitations before acceptance; keep focused local commits. Push remains blocked by the earlier automatic-review rejection.

## Implemented and verified

The strict shared proposal and filename contracts accept HTML or Markdown, bind the receipt to the frozen format, and reject a mismatched filename even with valid bytes/digests. Both formats use the existing private source review, saved-source fence, verified media and final session/Project checks. The server dispatches to a format-specific renderer without persisting output. The shared Radio controls in Export preserve source/options across format changes, clear old bytes, refresh source review after configuration changes and expose format-specific preparation and explicit Download labels. Markdown describes annotation colors separately from the reader's fonts/page appearance.

The renderer packages guide.md, referenced originals, README and separate presentation derivatives when needed. Native CommonMark parsing tests cover every supported block, escaped hostile prose and destinations, rich emphasis boundaries, whitespace/hard breaks, Unicode and nested lists. Pixel tests cover ordered marks and outward whole-pixel crop; animation tests cover lossless animated WebP frame/timing/loop and oriented sources. Four treated 1920×1080 screenshots succeed under defaults; an oversized single presentation fails its peak fence. Frame/time/input/output limits remain bounded. Sharp completes its currently bounded native stage before server admission is released on cancellation, then discards output and starts no later stage; it does not claim immediate native cancellation.

Final root verification: `bun run check` passed (`/tmp/ossie-markdown-final-check-075.log`); shared/controller/Markdown/HTML/redaction tests passed 50 tests/322 assertions (`/tmp/ossie-markdown-focused-final-075.log`); isolated actual HTTP tests passed 6 tests/121 assertions after final renderer changes (`/tmp/ossie-markdown-http-final-root-075.log`). HTTP checks preserve HTML behavior and cover both-format actual local PNG/GIF packaging, exact receipts, invalid/stale proposals, immutable baselines, configured budgets and session expiry during real media lock waits.

Actual browser verification used disposable Owner/Member data, with 1280×800 desktop and settled 390×844 narrow views. Matching Doop export chooser desktop TXk4udItu7 and narrow u3RqlEl_ex were inspected for this slice; ready/error treatments reuse slice074. PDF remains absent from enabled choices. Keyboard ArrowRight selects Markdown, Escape dismisses Share and restores focus to Share Document. Switching back to HTML preserves source/options and clears Markdown Ready. Actual explicit downloads produced a 39,188-byte Markdown archive (guide, README, exact PNG/GIF, annotated/cropped PNG) and a separate HTML archive. HTML preparation, cancellation, simulated disconnected preparation and successful Markdown retry produced no automatic downloads; a fresh review after format changes recovered from failure. Member preparation succeeds while authorized; real Member removal clears editor/Share/prepared state.

The extracted Markdown was parsed with Bun's native CommonMark reader for QA, with a test-only local rendered.html outside the package. Desktop/narrow screenshots were inspected (`/tmp/ossie-markdown-reader-{desktop,narrow}-075.png`): bold/italic, nested ordered list starting at7, literal hostile text, Unicode, Tip, original-image link and visible crop/Blur/Box/Arrow survive; images decode locally, there are no executable scripts/unsafe destinations or horizontal overflow. PNG/GIF SHA matches originals; GIF retains two frames with100/200ms delays and the presentation is576×324. Independent database/media comparisons after downloads/cancellation/retry/access loss preserve Draft, History, Publication, media claims and original bytes.

All synthetic schema/media storage were independently verified removed, the fixture service stopped and three named QA browsers closed. The user's existing in-app browser was preserved. Synthetic credentials and archive/screenshot evidence remain private outside Git.

Limitations: reader support for safe generated inline HTML/animated WebP varies; README explains anchors/emphasis boundaries and presentation files. Markdown typography, wrapping and image scaling belong to the reader; raster annotation widths cannot remain fixed display pixels across every reader width. Original packaged pixels survive Crop/Blur; true Redaction uses only the selected derivative. Native rendering/ZIP compression may complete a bounded active stage after UI cancellation. No all-reader/all-theme/mobile-touch/production deployment certification is claimed. PDF, analytics, Demo distribution and remaining application work continue. Focused commits:0ce22d6,e952ae2,dd8e64a,6a3d4c6,5c3ba48,1394c4d; all local, no push claimed.
