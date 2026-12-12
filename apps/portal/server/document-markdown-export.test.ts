import { expect, test } from "bun:test";
import sharp from "sharp";
import { unzipSync, strFromU8 } from "fflate";
import { buildDocumentMarkdownArchive } from "./document-markdown-export";
import type { DocumentExportInput } from "./document-export-input";
import { documentExportLimits } from "./document-export-limits";
import { renderRedaction } from "./media-redaction";
test('font-pair changes leave Markdown reader typography external and packaged content unchanged', async () => {
  const bytes = await sharp({ create: { width: 40, height: 20, channels: 4, background: '#3556be' } }).png().toBuffer();
  const input = fixture(bytes);
  const original = unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  const changed = unzipSync((await buildDocumentMarkdownArchive({ ...input, fontPair: 'atelier' })).bytes);
  expect(Object.keys(changed).sort()).toEqual(Object.keys(original).sort());
  for (const path of Object.keys(original)) expect(changed[path]).toEqual(original[path]);
  expect(Object.keys(changed).some(path => path.startsWith('fonts/'))).toBe(false);
  expect(strFromU8(changed['README.txt']!)).toContain('The reader controls page typography');
});
function fixture(bytes: Uint8Array, mimeType = "image/png", width = 40, height = 20): DocumentExportInput {
  return {
    source: {
      kind: "publication",
      publicationId: "01ARZ3NDEKTSV4RRFFQ69G5FAV"
    },
    sourceLabel: "Published copy",
    theme: "ossie-pop",
    fontPair: "ossie-pop",
    options: {
      includeContents: true,
      includeSourceLinks: true,
      includeCaptions: true,
      themeColors: true
    },
    assets: [{
        id: "selected",
        mimeType,
        width,
        height,
        bytes
      }],
    draft: {
      schemaVersion: 1,
      kind: "document",
      title: "<script>alert(1)</script> # heading",
      summary: "[evil](javascript:alert(1)) & Unicode \u65E5\u672C\u8A9E",
      locale: "en",
      cover: null,
      icon: null,
      tags: [],
      sections: [{
          id: "section",
          title: "First [section]",
          blocks: [{
              id: "step",
              type: "step",
              title: "Step *literal*",
              body: {
                type: "doc",
                content: [{
                    type: "paragraph",
                    content: [{
                        type: "text",
                        text: "Bold",
                        marks: [{
                            type: "bold"
                          }]
                      }, {
                        type: "text",
                        text: " and "
                      }, {
                        type: "text",
                        text: "italic",
                        marks: [{
                            type: "italic"
                          }]
                      }, {
                        type: "hardBreak"
                      }, {
                        type: "text",
                        text: "Safe link",
                        marks: [{
                            type: "link",
                            attrs: {
                              href: "https://example.test/a(b)?x=1&y=2",
                              target: "_blank",
                              rel: "noopener noreferrer nofollow",
                              class: null,
                              title: null
                            }
                          }]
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
                                text: "Parent"
                              }]
                          }, {
                            type: "bulletList",
                            content: [{
                                type: "listItem",
                                content: [{
                                    type: "paragraph",
                                    content: [{
                                        type: "text",
                                        text: "Child"
                                      }]
                                  }]
                              }]
                          }]
                      }]
                  }]
              },
              assetId: "selected",
              altText: "Original [screenshot]",
              sourceUrl: "https://example.test/source",
              annotations: []
            }, {
              id: "tip",
              type: "tip",
              body: {
                type: "doc",
                content: [{
                    type: "paragraph",
                    content: [{
                        type: "text",
                        text: "Last tip"
                      }]
                  }]
              }
            }, {
              id: "divider",
              type: "divider"
            }]
        }]
    }
  };
}
test('Markdown prefixes a literal saved emoji without changing title, filename or media', async () => {
 for(const icon of ['👩🏽‍💻','#️⃣','*️⃣']){
  const input=fixture(new Uint8Array());input.assets=[];input.draft.sections=[];input.draft.title='प्रक्रिया <guide>';input.draft.icon=icon;
  const original=structuredClone(input),baseline=await buildDocumentMarkdownArchive({...input,draft:{...input.draft,icon:null}}),result=await buildDocumentMarkdownArchive(input);
  const files=unzipSync(result.bytes),html=Bun.markdown.html(strFromU8(files['guide.md']!));
  expect(html).toContain(`<h1>${icon} प्रक्रिया &lt;guide&gt;</h1>`);expect(html).not.toContain('<em>');expect(result.filename).toBe(baseline.filename);expect(Object.keys(files).sort()).toEqual(Object.keys(unzipSync(baseline.bytes)).sort());expect(input).toEqual(original);
  expect(Bun.markdown.html(strFromU8(unzipSync(baseline.bytes)['guide.md']!))).toContain('<h1>प्रक्रिया &lt;guide&gt;</h1>');
 }
});
test('Markdown rejects unsupported icon values before packaging output', async () => {
 const input=fixture(new Uint8Array());input.assets=[];input.draft.sections=[];
 for(const icon of ['<img src=x>', '🐙🐙', '❤', {}, undefined])await expect(buildDocumentMarkdownArchive({...input,draft:{...input.draft,icon:icon as never}})).rejects.toThrow('Draft');
});
test("CommonMark parser preserves visible order, rich grammar and safe literal author text with local images", async () => {
  const source = await sharp({
    create: {
      width: 40,
      height: 20,
      channels: 4,
      background: "#f753a4"
    }
  }).png().toBuffer(), input = fixture(source);
  const zip = unzipSync((await buildDocumentMarkdownArchive(input)).bytes), md = strFromU8(zip["guide.md"]!), html = Bun.markdown.html(md);
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("href=\"javascript:");
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("\u65E5\u672C\u8A9E");
  expect(html).toContain("<strong>Bold</strong>");
  expect(html).toContain("<em>italic</em>");
  expect(html).toContain("<br");
  expect(html).toContain("<ol start=\"7\">");
  expect(html).toContain("<ul>");
  expect(html).toContain("href=\"https://example.test/a(b)?x=1&amp;y=2\"");
  expect(html).toContain("src=\"media/asset-1.png\"");
  expect(html).toContain("alt=\"Original [screenshot]\"");
  expect(html.indexOf("Step *literal*")).toBeLessThan(html.indexOf("Last tip"));
  expect(Array.from(zip["media/asset-1.png"]!)).toEqual(Array.from(source));
  expect(Object.keys(zip)).toEqual(["media/asset-1.png", "guide.md", "README.txt"]);
});
test.each([
  ["https://example.test/review?label=&copy;", "https://example.test/review?label=&amp;copy;"],
  ["https://example.test/review?label=&#169;", "https://example.test/review?label=&amp;#169;"],
  ["https://example.test/review?label=&#xA9;", "https://example.test/review?label=&amp;#xA9;"],
  ["https://example.test/review?label=&amp;copy;", "https://example.test/review?label=&amp;amp;copy;"],
])("CommonMark preserves literal entity-like body URL while refusing unsupported source URL %s", async (url, htmlDestination) => {
  const original = await sharp({ create: { width: 40, height: 20, channels: 4, background: "#8956c9" } }).png().toBuffer();
  const input = fixture(original), step = input.draft.sections[0]!.blocks[0]!;
  if (step.type !== "step") throw new Error("fixture");
  step.sourceUrl = url;
  step.body = { type: "doc", content: [{ type: "paragraph", content: [{
    type: "text", text: "Review", marks: [{ type: "link", attrs: {
      href: url, target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null,
    } }],
  }] }] };
  const baseline = structuredClone(input);
  const archive = unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  const html = Bun.markdown.html(strFromU8(archive["guide.md"]!));
  // Rich-body destinations permit queries/entities; captured source destinations
  // reject query/fragment URLs under the distinct accepted source contract.
  expect(html.split(`href="${htmlDestination}"`).length - 1).toBe(1);
  expect(html).not.toContain('>Source page</a>');
  expect(archive["media/asset-1.png"]).toEqual(original);
  expect(input).toEqual(baseline);
});
test.each([
  ['  https://example.test/source  ', 'https://example.test/source'],
  ['https://example.test/wiki/A page', 'https://example.test/wiki/A%20page'],
])('CommonMark archive retains an accepted literal source destination %s', async (sourceUrl, destination) => {
  const bytes = await sharp({ create: { width: 40, height: 20, channels: 4, background: '#8956c9' } }).png().toBuffer();
  const input = fixture(bytes), step = input.draft.sections[0]!.blocks[0]!;
  if (step.type !== 'step') throw Error('fixture');
  step.sourceUrl = sourceUrl;
  const before = structuredClone(input), archive = unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  const html = Bun.markdown.html(strFromU8(archive['guide.md']!));
  expect(html).toContain(`href="${destination}">Source page</a>`);
  expect(archive['media/asset-1.png']).toEqual(bytes);
  expect(input).toEqual(before);
});
test.each([
  'javascript:alert(1)', 'ftp://example.test/source', 'https://user:secret@example.test/source',
  'https://example.test/source?private=1', 'https://example.test/source#private',
])('CommonMark source links enforce the accepted source grammar independently of body links: %s', async sourceUrl => {
  const bytes = await sharp({ create: { width: 40, height: 20, channels: 4, background: '#8956c9' } }).png().toBuffer();
  const input = fixture(bytes), step = input.draft.sections[0]!.blocks[0]!;
  if (step.type !== 'step') throw Error('fixture');
  step.sourceUrl = sourceUrl;
  const before = structuredClone(input), archive = unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  const html = Bun.markdown.html(strFromU8(archive['guide.md']!));
  expect(html).not.toContain('>Source page</a>');
  expect(html).toContain('href="https://example.test/a(b)?x=1&amp;y=2"');
  expect(archive['media/asset-1.png']).toEqual(bytes);
  expect(input).toEqual(before);
});
test("native-pixel crop and ordered marks render to local presentation while exact originals remain retained", async () => {
  const raw = Buffer.alloc(40 * 20 * 4);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 40; x++)
      raw.set([x * 6, y * 12, 80, 255], (y * 40 + x) * 4);
  const source = await sharp(raw, {
    raw: {
      width: 40,
      height: 20,
      channels: 4
    }
  }).png().toBuffer(), input = fixture(source), step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  step.crop = {
    x: 0.25,
    y: 0,
    width: 0.5,
    height: 1
  };
  step.annotations = [{
      id: "highlight",
      type: "highlight",
      x: 0.25,
      y: 0,
      width: 0.5,
      height: 1,
      label: "Highlight"
    }, {
      id: "blur",
      type: "blur",
      x: 0.25,
      y: 0,
      width: 0.5,
      height: 1,
      label: "Blur after highlight"
    }];
  const zip = unzipSync((await buildDocumentMarkdownArchive(input)).bytes), output = await sharp(zip["media/presentation-1.png"]!).ensureAlpha().raw().toBuffer({
    resolveWithObject: true
  });
  expect([output.info.width, output.info.height]).toEqual([20, 20]);
  const center = (10 * 20 + 10) * 4;
  expect(Math.abs(output.data[center + 2]! - 80)).toBeLessThanOrEqual(1);
  expect(output.data[center]).toBeGreaterThan(105);
  expect(output.data[center]).toBeLessThan(135);
  expect(Array.from(zip["media/asset-1.png"]!)).toEqual(Array.from(source));
  expect(strFromU8(zip["guide.md"]!)).toContain("media/presentation-1.png");
});
test("treated animation retains all frames, timing and looping while untreated GIF bytes remain identical", async () => {
  const width = 40, height = 20, raw = Buffer.concat([Buffer.alloc(width * height * 3, 30), Buffer.alloc(width * height * 3, 180)]);
  const source = await sharp(raw, {
    raw: {
      width,
      height: height * 2,
      channels: 3,
      pageHeight: height
    }
  }).gif({
    delay: [70, 130],
    loop: 3,
    keepDuplicateFrames: true
  }).toBuffer(), input = fixture(source, "image/gif"), step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  step.crop = {
    x: 0.25,
    y: 0,
    width: 0.5,
    height: 1
  };
  input.draft.sections[0]!.blocks.push({
    id: "gif",
    type: "gif",
    assetId: "selected",
    altText: "Animated original"
  });
  const zip = unzipSync((await buildDocumentMarkdownArchive(input)).bytes), metadata = await sharp(zip["media/presentation-1.webp"]!, {
    animated: true
  }).metadata();
  expect(metadata.pages).toBe(2);
  expect(metadata.delay).toEqual([70, 130]);
  expect(metadata.loop).toBe(3);
  expect(metadata.pageHeight).toBe(20);
  expect(metadata.width).toBe(20);
  expect(Array.from(zip["media/asset-1.gif"]!)).toEqual(Array.from(source));
  expect(strFromU8(zip["guide.md"]!)).toContain("media/asset-1.gif");
});
test("oversized media/output and cancelled preparation produce no partial archive", async () => {
  const source = await sharp({
    create: {
      width: 40,
      height: 20,
      channels: 4,
      background: "red"
    }
  }).png().toBuffer(), input = fixture(source);
  await expect(buildDocumentMarkdownArchive(input, {
    ...documentExportLimits({}),
    maxInputBytes: 4
  })).rejects.toThrow();
  await expect(buildDocumentMarkdownArchive(input, {
    ...documentExportLimits({}),
    maxOutputBytes: 4
  })).rejects.toThrow();
  const controller = new AbortController();
  controller.abort();
  await expect(buildDocumentMarkdownArchive(input, undefined, controller.signal)).rejects.toThrow();
});
test("empty/whitespace marks, boundary whitespace and authored newlines preserve literal text without creating blocks", async () => {
  const source = await sharp({
    create: {
      width: 40,
      height: 20,
      channels: 4,
      background: "red"
    }
  }).png().toBuffer(), input = fixture(source), step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  input.draft.title = "Title\n\n# fake heading\n```html\n<img src=x onerror=evil()>\n```";
  step.body = {
    type: "doc",
    content: [{
        type: "paragraph",
        content: [{
            type: "text",
            text: "",
            marks: [{
                type: "bold"
              }]
          }, {
            type: "text",
            text: "   ",
            marks: [{
                type: "bold"
              }, {
                type: "italic"
              }]
          }, {
            type: "text",
            text: " leading ",
            marks: [{
                type: "bold"
              }]
          }, {
            type: "text",
            text: ".",
            marks: [{
                type: "bold"
              }]
          }, {
            type: "text",
            text: "both",
            marks: [{
                type: "bold"
              }, {
                type: "italic"
              }]
          }, {
            type: "hardBreak"
          }, {
            type: "text",
            text: "<img src=x>\n\n---\n<script>bad()</script>"
          }]
      }, {
        type: "paragraph",
        content: [{
            type: "hardBreak"
          }, {
            type: "text",
            text: "Line after leading break"
          }]
      }]
  };
  const zip = unzipSync((await buildDocumentMarkdownArchive(input)).bytes), html = Bun.markdown.html(strFromU8(zip["guide.md"]!));
  expect(html).toContain("<strong>leading</strong>");
  expect(html).toContain("<strong>.</strong>");
  expect(html).toMatch(/<(em|strong)><(em|strong)>both<\//);
  expect(html).not.toContain("<img src=x>");
  expect(html).not.toContain("<script>bad()");
  expect(html).not.toContain("<pre>");
  expect(html.match(/<h1>/g)).toHaveLength(1);
  expect(html.match(/<hr/g)).toHaveLength(1);
  expect(html).toContain("<br />Line after leading break");
});
test("all annotation kinds use source coordinates and disabling theme colors leaves source pixels colored", async () => {
  const source = await sharp({
    create: {
      width: 40,
      height: 20,
      channels: 4,
      background: "#f753a4"
    }
  }).png().toBuffer(), input = fixture(source), step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  step.annotations = [{
      id: "box",
      type: "box",
      x: 0.25,
      y: 0.25,
      width: 0.5,
      height: 0.5,
      label: "Box",
      color: "highlight"
    }, {
      id: "arrow",
      type: "arrow",
      x: 0,
      y: 0.5,
      endX: 1,
      endY: 0.5,
      label: "Arrow"
    }];
  const themed = unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  expect(strFromU8(themed["guide.md"]!)).toContain("**Annotations:**\n\n- Box: Box\n- Arrow: Arrow");
  const colored = await sharp(themed["media/presentation-1.png"]!).ensureAlpha().raw().toBuffer();
  const box = (5 * 40 + 10) * 4;
  expect([...colored.subarray(box, box + 4)]).toEqual([255, 200, 69, 255]);

  input.options.themeColors = false;
  const zip = unzipSync((await buildDocumentMarkdownArchive(input)).bytes), raw = await sharp(zip["media/presentation-1.png"]!).ensureAlpha().raw().toBuffer();
  expect([...raw.subarray(0, 4)]).toEqual([247, 83, 164, 255]);
  expect(raw[box]).toBe(raw[box + 1]);
  expect(raw[box + 1]).toBe(raw[box + 2]);
  const arrow = (10 * 40 + 20) * 4;
  expect(raw[arrow]).toBe(raw[arrow + 1]);
  expect(raw[arrow + 1]).toBe(raw[arrow + 2]);
});
test("peak decoded and aggregate frame limits reject presentation work before allocation, without changing originals", async () => {
  const source = await sharp({
    create: {
      width: 40,
      height: 20,
      channels: 4,
      background: "red"
    }
  }).png().toBuffer(), input = fixture(source), step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  step.crop = {
    x: 0,
    y: 0,
    width: 1,
    height: 1
  };
  await expect(buildDocumentMarkdownArchive(input, {
    ...documentExportLimits({}),
    maxRenderBytes: 10000
  })).rejects.toThrow("limit");
  input.draft.sections[0]!.blocks.push({
    ...step,
    id: "second"
  });
  await expect(buildDocumentMarkdownArchive(input, {
    ...documentExportLimits({}),
    maxRenderFrames: 1
  })).rejects.toThrow("limit");
  expect(Array.from(input.assets[0]!.bytes)).toEqual(Array.from(source));
});
test("ordinary full-HD annotated screenshot renders within default bounded export resources", async () => {
  const width = 1920, height = 1080, source = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: "#f753a4"
    }
  }).png().toBuffer(), input = fixture(source, "image/png", width, height), step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  step.annotations = [{
      id: "blur",
      type: "blur",
      x: 0.1,
      y: 0.1,
      width: 0.2,
      height: 0.2,
      label: "Blur"
    }, {
      id: "box",
      type: "box",
      x: 0.5,
      y: 0.5,
      width: 0.2,
      height: 0.2,
      label: "Box"
    }, {
      id: "arrow",
      type: "arrow",
      x: 0,
      y: 0,
      endX: 1,
      endY: 1,
      label: "Arrow"
    }];
  const zip = unzipSync((await buildDocumentMarkdownArchive(input)).bytes), metadata = await sharp(zip["media/presentation-1.png"]!).metadata();
  expect(metadata.width).toBe(width);
  expect(metadata.height).toBe(height);
  expect(Array.from(zip["media/asset-1.png"]!)).toEqual(Array.from(source));
});
test("oriented source crop uses displayed coordinates and only selected source/presentation files are retained", async () => {
  const width = 40, height = 20, raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      raw.set([x * 6, y * 12, 80], (y * width + x) * 3);
  const selected = await sharp(raw, {
    raw: {
      width,
      height,
      channels: 3
    }
  }).jpeg().withMetadata({
    orientation: 6
  }).toBuffer(), input = fixture(selected, "image/jpeg", height, width), step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  step.crop = {
    x: 0.25,
    y: 0.25,
    width: 0.5,
    height: 0.5
  };
  const zip = unzipSync((await buildDocumentMarkdownArchive(input)).bytes), actual = await sharp(zip["media/presentation-1.png"]!).ensureAlpha().raw().toBuffer(), expected = await sharp(selected).autoOrient().extract({
    left: 5,
    top: 10,
    width: 10,
    height: 20
  }).ensureAlpha().raw().toBuffer();
  expect(actual).toEqual(expected);
  expect(Array.from(zip["media/asset-1.jpg"]!)).toEqual(Array.from(selected));
  expect(Object.keys(zip).filter(name => name.startsWith("media/"))).toEqual(["media/asset-1.jpg", "media/presentation-1.png"]);
  expect(strFromU8(zip["guide.md"]!)).toContain("[Original screenshot](media/asset-1.jpg)");
});
test("a truly redacted selected source never packages its pre-redaction original", async () => {
  const original = await sharp({
    create: {
      width: 40,
      height: 20,
      channels: 4,
      background: "#f753a4"
    }
  }).png().toBuffer(), redacted = await renderRedaction(original, {
    x: 0.25,
    y: 0.25,
    width: 0.5,
    height: 0.5
  }, 100000), input = fixture(redacted.bytes), step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  step.crop = {
    x: 0.25,
    y: 0.25,
    width: 0.5,
    height: 0.5
  };
  const zip = unzipSync((await buildDocumentMarkdownArchive(input)).bytes), pixels = await sharp(zip["media/presentation-1.png"]!).ensureAlpha().raw().toBuffer();
  expect(Array.from(zip["media/asset-1.png"]!)).toEqual(Array.from(redacted.bytes));
  expect([...pixels.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
  expect(Object.values(zip).some(bytes => Buffer.from(bytes).equals(original))).toBe(false);
});

test("four full-HD treated Steps release per-Step working sets while one oversized Step is bounded", async () => {
  const width = 1920, height = 1080;
  const source = await sharp({ create: { width, height, channels: 4, background: "#f753a4" } }).png().toBuffer();
  const input = fixture(source, "image/png", width, height);
  const step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step") throw new Error("fixture");
  step.annotations = [{ id: "blur", type: "blur", x: .1, y: .1, width: .2, height: .2, label: "Blur" }];
  input.draft.sections[0]!.blocks = Array.from({ length: 4 }, (_, index) => ({ ...step, id: `step-${index}` }));
  const archive = unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  expect(Object.keys(archive).filter(path => path.startsWith("media/presentation-"))).toHaveLength(4);
  const oversized = await sharp({ create: { width: 3840, height: 2160, channels: 4, background: "red" } }).png().toBuffer();
  const largeInput = fixture(oversized, "image/png", 3840, 2160);
  const largeStep = largeInput.draft.sections[0]!.blocks[0];
  if (largeStep.type !== "step") throw new Error("fixture");
  largeStep.crop = { x: 0, y: 0, width: 1, height: 1 };
  await expect(buildDocumentMarkdownArchive(largeInput)).rejects.toThrow("limit");
});

test("cancellation during active native image work waits for completion and never starts later Steps", async () => {
  const width = 1920, height = 1080;
  const source = await sharp({ create: { width, height, channels: 4, background: "#f753a4" } }).png().toBuffer();
  const input = fixture(source, "image/png", width, height);
  const step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step") throw new Error("fixture");
  step.annotations = [{ id: "blur", type: "blur", x: .1, y: .1, width: .8, height: .8, label: "Blur" }];
  input.draft.sections[0]!.blocks.push({ ...step, id: "later", assetId: "later-unavailable" });
  input.assets.push({ ...input.assets[0]!, id: "later-unavailable", bytes: new TextEncoder().encode("invalid later image") });
  const controller = new AbortController();
  let observedNativeWork = false;
  const timer = setInterval(() => {
    if (sharp.counters().process > 0) {
      observedNativeWork = true;
      controller.abort();
      clearInterval(timer);
    }
  }, 1);
  try {
    await expect(buildDocumentMarkdownArchive(input, undefined, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(observedNativeWork).toBe(true);
    expect(sharp.counters().process).toBe(0);
    expect(sharp.counters().queue).toBe(0);
  } finally {
    clearInterval(timer);
  }
});

test('Markdown records saved content language without changing literal guide or packaged media', async () => {
  const bytes = await sharp({create:{width:40,height:20,channels:4,background:'#3556be'}}).png().toBuffer();
  const input = fixture(bytes);
  input.draft.title='प्रक्रिया <guide>';
  const baseline=unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  const localized=unzipSync((await buildDocumentMarkdownArchive({...input,draft:{...input.draft,locale:'hi-IN'}})).bytes);
  expect(Object.keys(localized).sort()).toEqual(Object.keys(baseline).sort());
  expect(localized['guide.md']).toEqual(baseline['guide.md']);
  expect(localized['media/asset-1.png']).toEqual(baseline['media/asset-1.png']);
  expect(strFromU8(localized['README.txt']!)).toContain('Content language: hi-IN');
  expect(strFromU8(localized['README.txt']!)).toContain('Markdown readers control language presentation');
  expect(input.draft.locale).toBe('en');
});

test('Markdown includes an accessible cover and exact original without duplicate shared media', async () => {
  const bytes=await sharp({create:{width:40,height:20,channels:4,background:'#3556be'}}).png().toBuffer();
  const input=fixture(bytes);
  input.draft.cover={assetId:input.assets[0]!.id,altText:'Cover <image>'};
  const zip=unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  expect(strFromU8(zip['guide.md']!)).toContain('![Cover \\<image\\>](media/asset-1.png)');
  expect(Array.from(zip['media/asset-1.png']!)).toEqual(Array.from(input.assets[0]!.bytes));
  expect(Object.keys(zip).filter(path=>path.startsWith('media/asset-'))).toHaveLength(1);
  input.draft.cover={assetId:'missing-cover',altText:'Unavailable'};
  await expect(buildDocumentMarkdownArchive(input)).rejects.toThrow('media');
});

test('Markdown screenshot alternatives fall back to the Step instruction and retain decorative semantics', async () => {
  const bytes=await sharp({create:{width:40,height:20,channels:4,background:'#3556be'}}).png().toBuffer();
  const input=fixture(bytes),step=input.draft.sections[0]!.blocks.find(block=>block.type==='step');
  if(!step||step.type!=='step')throw Error('Expected Step fixture');
  step.altText='';step.title='Open account menu';
  const original=structuredClone(input.draft);
  const markdown=strFromU8(unzipSync((await buildDocumentMarkdownArchive(input)).bytes)['guide.md']!);
  expect(markdown).toContain('![Open account menu](media/asset-1.png)');
  expect(input.draft).toEqual(original);
  step.decorative=true;
  const decorative=strFromU8(unzipSync((await buildDocumentMarkdownArchive(input)).bytes)['guide.md']!);
  expect(decorative).toContain('![](media/asset-1.png)');
  expect(decorative).not.toContain('![Open account menu]');
});

test('Markdown export retains authored body source literally, including tables and code', async () => {
  const bytes = await sharp({create:{width:40,height:20,channels:4,background:'#3556be'}}).png().toBuffer();
  const input = fixture(bytes), step = input.draft.sections[0]!.blocks[0]!;
  if (step.type !== 'step') throw new Error('fixture step');
  const source = '# Body heading\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```ts\nconst x = 1;\n```';
  step.body = {type:'doc',content:[{type:'markdown',text:source}]};
  const files = unzipSync((await buildDocumentMarkdownArchive(input)).bytes);
  const markdown = strFromU8(files[Object.keys(files).find(path => path.endsWith('.md'))!]!);
  expect(markdown).toContain(source);
});
