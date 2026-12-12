// Run with `bun apps/landing/build/example.ts` from a checkout with Chromium and unzip.
// The three original WebP files are lossless captures of the fictional Summit app in the films.
// Keep these examples independent of accounts, live links and the production database.
import { $ } from 'bun';
import { resolve } from 'node:path';
import type { DocumentExportInput } from '../../portal/server/document-export-input';
import { buildDocumentHtmlArchive } from '../../portal/server/document-html-export';
import { buildDocumentMarkdownArchive } from '../../portal/server/document-markdown-export';
import { buildDocumentPdf } from '../../portal/server/document-pdf-export';

const output = resolve(import.meta.dir, '../public/example');
const steps = [
  {
    title: 'Open the Cedar Ridge hike',
    instruction: 'Check the distance and difficulty, then choose Book a hike.',
    alt: 'Summit lists a moderate six-mile hike that takes four hours.',
    label: 'See departures',
    left: 68,
  },
  {
    title: 'Reserve your spot',
    instruction: 'Choose the free morning hike on June 14. Select Reserve 8:00 AM to confirm.',
    alt: 'The June 14 morning hike has four spots left.',
    label: 'Reserve a place',
    left: 718,
  },
  {
    title: 'Check your meeting point',
    instruction: 'Meet your guide at the Cedar Ridge trailhead at 8:00 AM. Select Done to close the confirmation.',
    alt: 'The booking confirmation lists one hiker and a reminder to bring water.',
    label: 'Finish',
    left: 68,
  },
];

const input: DocumentExportInput = {
  source: { kind: 'publication', publicationId: '01ARZ3NDEKTSV4RRFFQ69G5FAV' },
  sourceLabel: 'Ossie sample guide',
  theme: 'ossie-pop',
  fontPair: 'ossie-pop',
  options: { includeContents: false, includeCaptions: true, includeSourceLinks: false, themeColors: true },
  assets: await Promise.all(steps.map(async (_, i) => ({
    id: String(i + 1), mimeType: 'image/webp', width: 2240, height: 1260,
    bytes: await Bun.file(resolve(output, 'media', `asset-${i + 1}.webp`)).bytes(),
  }))),
  draft: {
    schemaVersion: 1, kind: 'document', title: 'Book a hike at Cedar Ridge',
    summary: 'Follow this sample booking in Summit, a fictional hiking app.',
    locale: 'en', tags: [], icon: null, cover: null,
    sections: [{
      id: 'summit', title: 'Reserve a morning hike',
      blocks: steps.map(({ title, instruction, alt, label, left }, i) => ({
        type: 'step', id: `step-${i + 1}`, title, altText: alt, assetId: String(i + 1), sourceUrl: null,
        body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: instruction }] }] },
        // Summit has a 1120 × 630 viewport. Mark the CTA with a little room on each side.
        annotations: [{
          type: 'box', id: `cta-${i + 1}`, label, color: 'primary', placement: i === 1 ? 'left' : 'right',
          x: (left - 8) / 1120, y: 468 / 630, width: 308 / 1120, height: 80 / 630,
        }],
      })),
    }],
  },
};
const pdf = await buildDocumentPdf(input, {
  pageSize: 'a4', orientation: 'portrait', includeCover: false, printBackground: true, imageQuality: 'original',
});
const html = await buildDocumentHtmlArchive(input);
const markdown = await buildDocumentMarkdownArchive(input);
await Bun.write(resolve(output, 'guide.pdf'), pdf.bytes);
await Bun.write(resolve(output, 'html.zip'), html.bytes);
await Bun.write(resolve(output, 'markdown.zip'), markdown.bytes);

// Preview the same HTML that is in the ZIP. Its media paths already match the source files.
await $`unzip -oq html.zip styles.css reader.js 'fonts/*'`.cwd(output);
await $`unzip -p html.zip index.html > guide.html`.cwd(output);
