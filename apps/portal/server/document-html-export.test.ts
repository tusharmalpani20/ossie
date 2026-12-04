import { expect, test } from "bun:test";
import { unzipSync, strFromU8 } from "fflate";
import { buildDocumentHtmlArchive, type DocumentHtmlExportInput } from "./document-html-export";
import { documentExportLimits } from "./document-export-limits";
const input: DocumentHtmlExportInput = {
  source: {
    kind: "publication",
    publicationId: "01ARZ3NDEKTSV4RRFFQ69G5FAV"
  },
  sourceLabel: "Published copy",
  theme: "atelier",
  fontPair: "atelier",
  options: {
    includeContents: true,
    includeSourceLinks: true,
    includeCaptions: true,
    themeColors: true
  },
  assets: [{
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
      mimeType: "image/gif",
      width: 400,
      height: 200,
      bytes: new TextEncoder().encode("GIF89a")
    }],
  draft: {
    schemaVersion: 1,
    kind: "document",
    title: "</title><script>bad()</script> Caf\u00E9",
    summary: "\u5B89\u5168 <img src=https://evil.test/a>",
    locale: "en",
    cover: null,
    icon: null,
    tags: [],
    sections: [{
        id: "section",
        title: "First",
        blocks: [{
            id: "step",
            type: "step",
            title: "Click <here>",
            body: {
              type: "doc",
              content: [{
                  type: "paragraph",
                  content: [{
                      type: "text",
                      text: "Safe & link",
                      marks: [{
                          type: "link",
                          attrs: {
                            href: "https://example.test/?a=1&b=2",
                            target: "_blank",
                            rel: "noopener noreferrer nofollow",
                            class: null,
                            title: null
                          }
                        }]
                    }]
                }]
            },
            assetId: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
            altText: "Animated screenshot",
            sourceUrl: "https://example.test/source",
            crop: {
              x: 0.25,
              y: 0,
              width: 0.5,
              height: 1
            },
            annotations: [{
                id: "blur",
                type: "blur",
                x: 0,
                y: 0,
                width: 0.2,
                height: 0.3,
                label: "secret"
              }, {
                id: "arrow",
                type: "arrow",
                x: 0,
                y: 0,
                endX: 1,
                endY: 1,
                label: "go",
                color: "primary"
              }]
          }, {
            id: "divider",
            type: "divider"
          }, {
            id: "tip",
            type: "tip",
            body: {
              type: "doc",
              content: [{
                  type: "paragraph",
                  content: [{
                      type: "text",
                      text: "Last"
                    }]
                }]
            }
          }]
      }]
  }
};
test('HTML exports saved emoji decoratively beside the title without changing title, filename or media', async () => {
 const fixture={...input,assets:[],draft:{...input.draft,title:'प्रक्रिया <guide>',locale:'hi-IN',sections:[],icon:'👩🏽‍💻'}};
 const original=structuredClone(fixture),baseline=await buildDocumentHtmlArchive({...fixture,draft:{...fixture.draft,icon:null}}),result=await buildDocumentHtmlArchive(fixture);
 const files=unzipSync(result.bytes),html=strFromU8(files['index.html']!);
 expect(html).toContain('<span class="document-icon" aria-hidden="true">👩🏽‍💻</span>');expect(html).toContain('<h1>प्रक्रिया &lt;guide&gt;</h1>');expect(html).toContain('<title>प्रक्रिया &lt;guide&gt;</title>');
 expect(result.filename).toBe(baseline.filename);expect(Object.keys(files).sort()).toEqual(Object.keys(unzipSync(baseline.bytes)).sort());expect(fixture).toEqual(original);
 expect(strFromU8(unzipSync(baseline.bytes)['index.html']!)).not.toContain('class="document-icon"');
});
test('HTML rejects unsupported icon values before packaging output', async () => {
 for(const icon of ['<img src=x>', '🐙🐙', '❤', {}, undefined])await expect(buildDocumentHtmlArchive({...input,draft:{...input.draft,icon:icon as never}})).rejects.toThrow('Draft');
});

test('an independently selected approved pair is packaged under neutral colors with original media', async () => {
  const archive = unzipSync((await buildDocumentHtmlArchive({
    ...input, theme: 'midnight-signal', fontPair: 'quiet-current',
    options: { ...input.options, themeColors: false },
  })).bytes);
  expect(strFromU8(archive['index.html']!)).toContain('data-ossie-theme="midnight-signal" data-ossie-font-pair="quiet-current"');
  const css = strFromU8(archive['styles.css']!);
  expect(css).toContain("font-family: 'Plus Jakarta Sans Variable'");
  expect(css).not.toContain("font-family: 'Instrument Sans Variable'");
  expect(Object.keys(archive).some(path => path.startsWith('fonts/') && path.includes('plus-jakarta-sans') && path.endsWith('.woff2'))).toBe(true);
  expect(archive['media/asset-1.gif']).toEqual(new Uint8Array(input.assets[0]!.bytes));
});
test("offline archive escapes author input, includes local animated selected media/fonts and ordered crop/annotations", async () => {
  const result = await buildDocumentHtmlArchive(input), zip = unzipSync(result.bytes), html = strFromU8(zip["index.html"]!);
  expect(html).toContain("&lt;/title&gt;&lt;script&gt;bad()&lt;/script&gt;");
  expect(html).not.toContain("<script>bad()");
  expect(html).toContain("\u5B89\u5168 &lt;img");
  expect(html).toContain("https://example.test/?a=1&amp;b=2");
  expect(html.indexOf("Click &lt;here&gt;")).toBeLessThan(html.indexOf("<hr"));
  expect(html.indexOf("<hr")).toBeLessThan(html.indexOf("Last"));
  expect(html).toContain("media/asset-1.gif");
  expect(Array.from(zip["media/asset-1.gif"]!)).toEqual(Array.from(input.assets[0]!.bytes));
  expect(html).toContain("aspect-ratio:1");
  expect(html).toContain("width:200%");
  expect(html).toContain("feGaussianBlur");
  expect(html.indexOf("class=\"document-blur\"")).toBeLessThan(html.indexOf("class=\"document-arrow-line\""));
  expect(html).toContain('data-annotation-color="primary"><line class="document-arrow-line"');
  expect(html).toContain("original screenshot still contains");
  expect(Object.keys(zip).some(p => p.startsWith("fonts/") && p.endsWith(".woff2"))).toBe(true);
  expect(Object.keys(zip)).toContain("README.txt");
  expect(strFromU8(zip["styles.css"]!)).not.toContain("@import");
  expect(strFromU8(zip["reader.js"]!)).not.toContain("fetch(");
});
test("options remove contents/source/captions without discarding rich text or media; missing or extra assets fail", async () => {
  const zip = unzipSync((await buildDocumentHtmlArchive({
    ...input,
    options: {
      includeContents: false,
      includeSourceLinks: false,
      includeCaptions: false,
      themeColors: false
    }
  })).bytes), html = strFromU8(zip["index.html"]!);
  expect(html).not.toContain("<nav");
  expect(html).not.toContain("Source page");
  expect(html).not.toContain("<figcaption");
  expect(html).toContain("Animated screenshot");
  expect(html).toContain("Safe &amp; link");
  await expect(buildDocumentHtmlArchive({
    ...input,
    assets: []
  })).rejects.toThrow();
  await expect(buildDocumentHtmlArchive({
    ...input,
    assets: [...input.assets, {
        ...input.assets[0]!,
        id: "unused"
      }]
  })).rejects.toThrow();
});
test("configured limits fail before packaging oversized media", async () => {
  await expect(buildDocumentHtmlArchive(input, {
    ...documentExportLimits({}),
    maxInputBytes: 5
  })).rejects.toThrow("limit");
  expect(() => documentExportLimits({
    EXPORT_MAX_ASSETS: "-1"
  })).toThrow();
});
test("unsafe rich text/source destinations never become executable anchors and hostile annotation labels remain text", async () => {
  const fixture = structuredClone(input), step = fixture.draft.sections[0]!.blocks[0];
  if (step?.type !== "step")
    throw new Error("fixture");
  step.sourceUrl = "javascript:alert(1)";
  step.body = {
    type: "doc",
    content: [{
        type: "paragraph",
        content: [{
            type: "text",
            text: "Bad destination",
            marks: [{
                type: "link",
                attrs: {
                  href: "javascript:alert(2)",
                  target: "_blank",
                  rel: "noopener noreferrer nofollow",
                  class: null,
                  title: null
                }
              }]
          }]
      }]
  };
  step.annotations[0]!.label = "\"/><img src=x onerror=alert(3)>";
  const html = strFromU8(unzipSync((await buildDocumentHtmlArchive(fixture)).bytes)["index.html"]!);
  expect(html).not.toContain("javascript:");
  expect(html).not.toContain("<img src=x");
  expect(html).toContain("&lt;img src=x onerror=alert(3)&gt;");
});
test.each([
  ['  https://example.test/source  ', 'https://example.test/source'],
  ['https://example.test/wiki/A page', 'https://example.test/wiki/A%20page'],
])('HTML archive retains an accepted literal source destination %s', async (sourceUrl, destination) => {
  const fixture = structuredClone(input), step = fixture.draft.sections[0]!.blocks[0]!;
  if (step.type !== 'step') throw Error('fixture');
  step.sourceUrl = sourceUrl;
  const before = structuredClone(fixture), archive = unzipSync((await buildDocumentHtmlArchive(fixture)).bytes);
  const sources: string[] = [];
  await new HTMLRewriter().on('a', { element(element) {
    if (element.getAttribute('lang') === 'en' && element.getAttribute('target') === '_blank')
      sources.push(new URL(element.getAttribute('href')!).href);
  } }).transform(new Response(strFromU8(archive['index.html']!))).text();
  expect(sources).toContain(destination);
  expect(Array.from(archive['media/asset-1.gif']!)).toEqual(Array.from(before.assets[0]!.bytes));
  expect(fixture).toEqual(before);
});
test.each([
  'javascript:alert(1)', 'ftp://example.test/source', 'https://user:secret@example.test/source',
  'https://example.test/source?private=1', 'https://example.test/source#private',
])('HTML source links enforce the accepted source grammar independently of body links: %s', async sourceUrl => {
  const fixture = structuredClone(input), step = fixture.draft.sections[0]!.blocks[0]!;
  if (step.type !== 'step') throw Error('fixture');
  step.sourceUrl = sourceUrl;
  const before = structuredClone(fixture), archive = unzipSync((await buildDocumentHtmlArchive(fixture)).bytes);
  const html = strFromU8(archive['index.html']!);
  expect(html).not.toContain('Source page</a>');
  expect(html).toContain('href="https://example.test/?a=1&amp;b=2"');
  expect(Array.from(archive['media/asset-1.gif']!)).toEqual(Array.from(before.assets[0]!.bytes));
  expect(fixture).toEqual(before);
});
test("operator output budget bounds fonts, markup and ZIP, and cancelled preparation returns no archive", async () => {
  await expect(buildDocumentHtmlArchive(input, {
    ...documentExportLimits({}),
    maxOutputBytes: 20
  })).rejects.toThrow("limit");
  const controller = new AbortController();
  controller.abort();
  await expect(buildDocumentHtmlArchive(input, documentExportLimits({}), controller.signal)).rejects.toThrow();
});
test("every visible block and supported rich text survives in source order without serializing hidden records", async () => {
  const fixture = structuredClone(input);
  fixture.assets = [];
  fixture.draft.sections = [{
      id: "empty",
      title: "Empty",
      blocks: []
    }, {
      id: "all",
      title: "Blocks",
      blocks: [{
          id: "header",
          type: "header",
          title: "Named header"
        }, {
          id: "text",
          type: "text",
          body: {
            type: "doc",
            content: [{
                type: "heading",
                attrs: {
                  level: 2
                },
                content: [{
                    type: "text",
                    text: "Rich heading"
                  }]
              }, {
                type: "orderedList",
                attrs: {
                  start: 7
                },
                content: [{
                    type: "listItem",
                    content: [{
                        type: "paragraph",
                        content: [{
                            type: "text",
                            text: "Emphasis",
                            marks: [{
                                type: "bold"
                              }, {
                                type: "italic"
                              }]
                          }, {
                            type: "hardBreak"
                          }, {
                            type: "text",
                            text: "new line"
                          }]
                      }]
                  }]
              }]
          }
        }, {
          id: "alert",
          type: "alert",
          body: {
            type: "doc",
            content: [{
                type: "bulletList",
                content: [{
                    type: "listItem",
                    content: [{
                        type: "paragraph",
                        content: [{
                            type: "text",
                            text: "Alert message"
                          }]
                      }]
                  }]
              }]
          }
        }]
    }];
  const html = strFromU8(unzipSync((await buildDocumentHtmlArchive(fixture)).bytes)["index.html"]!);
  expect(html).toContain("<h2>Empty</h2>");
  expect(html).toContain("<h3>Named header</h3>");
  expect(html).toContain("<h2>Rich heading</h2>");
  expect(html).toContain("<ol start=\"7\">");
  expect(html).toContain("<em><strong>Emphasis</strong></em><br>new line");
  expect(html.indexOf("Rich heading")).toBeLessThan(html.indexOf("Alert message"));
  expect(html).toContain("<ul><li>");
  expect(Object.keys(unzipSync((await buildDocumentHtmlArchive(fixture)).bytes)).some(name => name.startsWith("media/"))).toBe(false);
});

test("disabling theme colors neutralizes theme tokens while preserving screenshot and GIF pixels", async () => {
  const archive = unzipSync((await buildDocumentHtmlArchive({
    ...input,
    options: { ...input.options, themeColors: false },
  })).bytes);
  const css = strFromU8(archive["styles.css"]!);
  expect(css).not.toContain("filter:grayscale");
  expect(css).not.toContain("filter: grayscale");
  const colors = [...css.matchAll(/#([0-9a-f]{6})(?:[0-9a-f]{2})?\b/gi)];
  expect(colors.length).toBeGreaterThan(30);
  expect(colors.every(([, color]) => color!.slice(0, 2) === color!.slice(2, 4) && color!.slice(2, 4) === color!.slice(4, 6))).toBe(true);
  expect(Array.from(archive["media/asset-1.gif"]!)).toEqual(Array.from(input.assets[0]!.bytes));
});

test('packaged HTML declares the chosen saved Document language without changing literal author text', async () => {
  const fixture = {...input, draft:{...input.draft, locale:'hi-IN', title:'प्रक्रिया <guide>'}};
  const zip = unzipSync((await buildDocumentHtmlArchive(fixture)).bytes);
  const html = strFromU8(zip['index.html']!);
  expect(html).toContain('<html lang="hi-IN"');
  expect(html).toContain('<h1>प्रक्रिया &lt;guide&gt;</h1>');
  expect(input.draft.locale).toBe('en');
});

test('non-English HTML keeps generated interface labels English and literal authored labels in the saved language', async () => {
  const fixture = {...input, draft:{...input.draft, locale:'hi-IN'}};
  const html = strFromU8(unzipSync((await buildDocumentHtmlArchive(fixture)).bytes)['index.html']!);
  expect(html).toContain('<nav lang="en" aria-label="Contents">');
  expect(html).toContain('<a lang="hi-IN" href="#section-1">');
  expect(html).toContain('<p lang="en" class="source-label">');
  expect(html).toContain('lang="en" target="_blank"');
  expect(html).toContain('<figcaption lang="en">');
  expect(html).toContain('<span lang="hi-IN">secret</span>');
});

test('HTML includes cover originals exactly once and renders fitted accessible literal descriptions', async () => {
  const coverAsset={...input.assets[0]!,id:'cover-image'};
  const fixture={...input,assets:[coverAsset,...input.assets],draft:{...input.draft,cover:{assetId:coverAsset.id,altText:'Cover <preview> 🐙'}}};
  const zip=unzipSync((await buildDocumentHtmlArchive(fixture)).bytes);
  const html=strFromU8(zip['index.html']!);
  expect(html).toContain('<figure class="document-cover"><img');
  expect(html).toContain('alt="Cover &lt;preview&gt; 🐙"');
  expect(Array.from(zip['media/asset-1.gif']!)).toEqual(Array.from(coverAsset.bytes));
  expect(strFromU8(zip['styles.css']!)).toContain('.document-cover img');
  const reused={...input,draft:{...input.draft,cover:{assetId:input.assets[0]!.id,altText:'Shared original'}}};
  const shared=unzipSync((await buildDocumentHtmlArchive(reused)).bytes);
  expect(Object.keys(shared).filter(path=>path.startsWith('media/'))).toHaveLength(input.assets.length);
  await expect(buildDocumentHtmlArchive({...fixture,assets:input.assets})).rejects.toThrow('media');
  expect(input.draft.cover).toBeNull();
});

test('HTML screenshot alternatives fall back to the Step instruction without rewriting stored content', async () => {
  const fixture=structuredClone(input),step=fixture.draft.sections[0]!.blocks[0]!;
  if(step.type!=='step')throw Error('Expected Step fixture');
  step.altText='';step.title='Open <account> menu';
  const original=structuredClone(fixture.draft);
  const html=strFromU8(unzipSync((await buildDocumentHtmlArchive(fixture)).bytes)['index.html']!);
  expect(html).toContain('alt="Open &lt;account&gt; menu"');
  expect(fixture.draft).toEqual(original);
  step.decorative=true;
  const decorative=strFromU8(unzipSync((await buildDocumentHtmlArchive(fixture)).bytes)['index.html']!);
  expect(decorative).toContain('alt=""');
  expect(decorative).not.toContain('alt="Open &lt;account&gt; menu"');
});

test('Markdown source renders headings, tables and code in offline HTML without executing HTML or embedding remote images', async () => {
  const value = structuredClone(input), step = value.draft.sections[0]!.blocks[0]!;
  if (step.type !== 'step') throw new Error('fixture step');
  step.body = {type:'doc',content:[{type:'markdown',text:'# Body heading\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```js\nconst x = 1;\n```\n\n<script>evil()</script>\n\n![Remote image](https://evil.test/pixel)\n\n[Unsafe](javascript:alert(1))'}]};
  const files = unzipSync((await buildDocumentHtmlArchive(value)).bytes), html = strFromU8(files['index.html']!);
  expect(html).toContain('<h1>Body heading</h1>');
  expect(html).toContain('<table>'); expect(html).toContain('<td>1</td>');
  expect(html).toContain('const x = 1;'); expect(html).not.toContain('<script>evil()');
  expect(html).not.toContain('src="https://evil.test/pixel"'); expect(html).not.toContain('href="javascript:');
});
