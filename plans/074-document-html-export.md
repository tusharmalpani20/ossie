# Packaged HTML Document export — slice074

Status: implementation started; not accepted or deployed. The full export scope remains PDF, packaged HTML and packaged Markdown under accepted decision25. This slice builds the first complete download path; Markdown and PDF follow with their actual renderers and options.

## Purpose and source

Add Export to Document Share with a functional packaged HTML option. Default to the explicitly selected immutable Publication (latest only when no explicit selection exists). Offer a separate **Unpublished saved Draft** choice; state that unsaved browser edits are excluded. Freeze saved generation/revision/canonical digest and reject stale Draft review rather than substitute newer content. Retained Publication export requires current Project read authority, including Members, and does not depend on an active Link. Current Draft edit authority is required for Draft export; all currently authorized Project reader roles are editors. Deleted Project/content and expired/revoked portal sessions deny both sources.

Read product/authoring/distribution/architecture/theme/component contracts. Root inspected actual Doop chooser TXk4udItu7/u3RqlEl_ex and ready receipt MN1jPFRutK/JcrevrhwnP. PDF-specific sample controls/counts are design references, not an enabled renderer or output estimate in this slice. Inspect matching preparation/error states before building them. Use shared Tabs, Fields, Select, Radio, Checkbox and Buttons.

## Server and output boundaries

Add a strict authorized export review and a bounded read-only POST generation endpoint scoped by Content and a frozen request UUID. Proposal contains exact Publication ID or saved Draft fence, HTML format/options and the reviewed publication theme. A changed theme requires fresh review. Reuse strict retained Publication materialization or strict native Draft decoding, exact same-source media claims, original SHA/MIME/oriented dimensions and final Project/session/deletion checks after all file work. Missing media fails the whole output with safe authorized usage guidance; never silently omit it.

Generate a ZIP containing index.html, local styles/script, current curated fonts, all visible referenced originals and usage instructions. Preserve block/Section order, rich text, safe outbound URLs, crop and ordered annotations including visual Blur, decorative/alt treatment and animated GIFs. True Redaction uses the selected derivative. Blur is presentation only and the package explains retained original pixels. Use generated archive paths and escaped content/attributes; no author text becomes executable code, filename path, CSS or source-fetch input. Package rendering cannot fetch external resources. Reuse shared annotation display geometry and centralized theme declarations rather than introducing an export palette.

Use a maintained ZIP dependency only when the renderer uses it. Enforce centralized bounded input/output/admission limits before file allocation. This read-only preparation persists no job/output, changes no Draft/Publication/History/Audit/Link/media reference and needs no migration. It returns one complete bounded binary attachment with exact request/source/theme/file metadata and integrity digest; never a partial ZIP. Cancel/disposal aborts client work and releases its Blob. No generated server file or public output URL exists.

## Client and download semantics

Separate Prepare from explicit Download: preparing/retrying never clicks a download. A failed read-only preparation can retry the frozen source safely; a changed source/theme needs explicit rereview. Show honest indeterminate preparation, ready filename/actual bytes/source, failure/retry and cancellation. Preserve options across Tabs while pending Link writes still disable navigation. Recheck current private authority before explicit Download, clear private results on full access loss and discard late responses. A user may deliberately repeat Download; reconnect/recovery must not do so automatically. Revoke object URLs on replacement/disposal. Do not claim the browser finished saving a file merely because Download was clicked.

## Acceptance

Write failing tests for strict source/options and archive escaping/media/path/source parity, plus HTTP isolation/stale source/final authority/media integrity. Run affected tests and `bun run check`. Use actual browser desktop/narrow Share and downloaded/extracted index.html, keyboard, no-public-request/private-loss, cancellation/retry and explicit Download behavior. Inspect offline extracted media/annotations/crop/fonts, Unicode and long content, with no broken hotlinks or external fetches. Compare exact immutable baseline before/after. Record actual download bytes/ZIP entries and cleanup evidence, limitations and remaining formats. Keep small focused local commits; GitHub push remains pending authorization after earlier automatic review rejection.
