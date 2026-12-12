import { expect, test } from "bun:test";
import sharp from "sharp";
import { buildDocumentPdf, DocumentPdfUnavailableError } from "./document-pdf-export";
import { documentExportLimits } from "./document-export-limits";
import type { DocumentExportInput } from "./document-export-input";
import type { DocumentExportPdfOptions } from "@ossie/shared";
const options: DocumentExportPdfOptions = {
  pageSize: "a4",
  orientation: "portrait",
  includeCover: true,
  printBackground: true,
  imageQuality: "original"
};
async function fixture(): Promise<DocumentExportInput> {
  const bytes = await sharp({
    create: {
      width: 100,
      height: 50,
      channels: 4,
      background: "#f753a4"
    }
  }).png().toBuffer();
  return {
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
        id: "selected",
        mimeType: "image/png",
        width: 100,
        height: 50,
        bytes
      }],
    draft: {
      schemaVersion: 1,
      kind: "document",
      title: "PDF Caf\u00E9 \u65E5\u672C\u8A9E <script>bad()</script>",
      summary: "Safe summary",
      locale: "en",
      cover: null,
      icon: null,
      tags: [],
      sections: [{
          id: "section",
          title: "Ordered section",
          blocks: [{
              id: "step",
              type: "step",
              title: "First step",
              body: {
                type: "doc",
                content: [{
                    type: "paragraph",
                    content: [{
                        type: "text",
                        text: "Bold text",
                        marks: [{
                            type: "bold"
                          }]
                      }, {
                        type: "hardBreak"
                      }, {
                        type: "text",
                        text: "Italic text",
                        marks: [{
                            type: "italic"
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
                                text: "Nested item"
                              }]
                          }]
                      }]
                  }]
              },
              assetId: "selected",
              altText: "Selected image",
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
                  x: 0.1,
                  y: 0.1,
                  width: 0.2,
                  height: 0.2,
                  label: "Blur label"
                }, {
                  id: "arrow",
                  type: "arrow",
                  x: 0,
                  y: 0,
                  endX: 1,
                  endY: 1,
                  label: "Arrow label"
                }]
            }, {
              id: "tip",
              type: "tip",
              body: {
                type: "doc",
                content: [{
                    type: "paragraph",
                    content: [{
                        type: "text",
                        text: "Last callout"
                      }]
                  }]
              }
            }]
        }]
    }
  };
}
async function inspect(bytes: Uint8Array) {
  async function command(args: string[]) {
    const p = Bun.spawn(args, {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe"
    });
    p.stdin.write(bytes);
    p.stdin.end();
    const output = await new Response(p.stdout).text();
    if (await p.exited !== 0)
      throw new Error("PDF inspection failed");
    return output;
  }
  return {
    info: await command(["pdfinfo", "-"]),
    text: await command(["pdftotext", "-", "-"]),
    fonts: await command(["pdffonts", "-"])
  };
}
test('sandboxed PDF embeds the approved font pair independently of the palette', async () => {
  const input = await fixture();
  input.fontPair = 'midnight-signal';
  const proof = await inspect((await buildDocumentPdf(input, options)).bytes);
  expect(proof.fonts).toContain('InstrumentSans');
  expect(proof.fonts).not.toContain('Literata');
  expect(proof.text).toContain('First step');
});
test("real sandboxed Chromium prints A4 fonts, literal text, source links, structured blocks and page numbers", async () => {
  const input = await fixture(), before = Buffer.from(input.assets[0]!.bytes), result = await buildDocumentPdf(input, options), proof = await inspect(result.bytes);
  expect(Buffer.from(result.bytes.subarray(0, 5)).toString()).toBe("%PDF-");
  expect(result.filename).toEndWith("-pdf.pdf");
  expect(proof.info).toMatch(/Tagged:\s+yes/);
  expect(proof.info).toContain("A4");
  expect(proof.text).toContain("Caf\u00E9");
  expect(proof.text).toContain("\u65E5\u672C\u8A9E");
  expect(proof.text).toContain("<script>bad()");
  expect(proof.text).toContain("</script>");
  expect(proof.text).toContain("Bold text");
  expect(proof.text).toContain("Nested item");
  expect(proof.text).toContain("Arrow label");
  expect(proof.text.indexOf("First step")).toBeLessThan(proof.text.indexOf("Last callout"));
  expect(Buffer.from(input.assets[0]!.bytes)).toEqual(before);
});
test("compact PDF starts the guide on page one and retains the source screenshot pixels at print density", async () => {
  const input = await fixture();
  const section = input.draft.sections[0]!, step = section.blocks[0]!, asset = input.assets[0]!;
  if (step.type !== "step") throw new Error("fixture");
  step.crop = undefined;
  step.annotations = [];
  step.body = { type: "doc", content: [] };
  section.blocks = [step];
  asset.width = 620;
  asset.height = 670;
  asset.bytes = await sharp({ create: { width: 620, height: 670, channels: 3, background: "#eee" } }).png().toBuffer();

  const pdf = await buildDocumentPdf(input, { ...options, includeCover: false });
  const proof = await inspect(pdf.bytes);
  const firstPage = proof.text.split("\f")[0]!;
  expect(firstPage).toContain("Safe summary");
  expect(firstPage).toContain("Contents");
  expect(firstPage).toContain("First step");
  const images = Bun.spawn(["pdfimages", "-list", "-"], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  images.stdin.write(pdf.bytes);
  images.stdin.end();
  const imageList = await new Response(images.stdout).text();
  expect(await images.exited).toBe(0);
  expect(imageList).toMatch(/^\s*1\s+\d+\s+image\s+620\s+670\s+.+\s120\s+120\s/m);

  const withCover = await inspect((await buildDocumentPdf(input, options)).bytes);
  const [cover, firstBodyPage] = withCover.text.split("\f");
  expect(cover).toContain("Safe summary");
  expect(firstBodyPage).toContain("Contents");
  expect(firstBodyPage).toContain("First step");
});
test("Letter landscape without cover prints long content across pages and dark theme remains readable without backgrounds", async () => {
  const input = await fixture();
  input.theme = "midnight-signal";
  const step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  step.body = {
    type: "doc",
    content: Array.from({
      length: 60
    }, (_, index) => ({
      type: "paragraph" as const,
      content: [{
          type: "text" as const,
          text: `Paragraph ${index + 1}: ${"Long readable content ".repeat(12)}`
        }]
    }))
  };
  const proof = await inspect((await buildDocumentPdf(input, {
    ...options,
    pageSize: "letter",
    orientation: "landscape",
    includeCover: false,
    printBackground: false,
    imageQuality: "compact"
  })).bytes);
  expect(proof.info).toMatch(/Page size:\s+792 x 612/);
  expect(Number(/Pages:\s+(\d+)/.exec(proof.info)![1])).toBeGreaterThan(2);
  expect(proof.text).toContain("Paragraph 60:");
  expect(proof.text).toContain("Last callout");
});
async function crowdedStep() {
  const input = await fixture();
  const step = input.draft.sections[0]!.blocks[0]!;
  if (step.type !== "step")
    throw new Error("fixture");
  delete step.crop;
  const asset = input.assets[0]!;
  asset.width = 960;
  asset.height = 300;
  asset.bytes = await sharp({
    create: { width: asset.width, height: asset.height, channels: 3, background: "#f5f3ff" }
  }).png().toBuffer();
  const labels = ["Verify the item quantity", "Crate row added automatically", "Verify the source warehouse"];
  step.annotations = labels.map((label, index) => ({
    id: `row-${index}`, type: "box", x: 0.04, y: 0.27 + index * 0.14, width: 0.92, height: 0.14, label
  }));

  return { input, labels, step };
}

test("PDF prints crowded screenshot annotation labels once and beside their screenshot", async () => {
  const { input, labels, step } = await crowdedStep();
  const { text } = await inspect((await buildDocumentPdf(input, { ...options, includeCover: false })).bytes);
  const screenshotPage = text.split("\f").find(page => page.includes(step.title))!;
  const normalized = screenshotPage.replace(/\s+/g, " ");
  for (const label of labels)
    expect(normalized.split(label)).toHaveLength(2);
  expect(screenshotPage).not.toMatch(/^\s*2\s+Crate row added automatically/m);
});
test("exported notes align beside rows for print and pair with row details on narrow screens", async () => {
  const { withDocumentPdfBrowser } = await import("./document-pdf-browser");
  const { documentPdfStyles } = await import("./document-pdf-styles");
  const { installDocumentPdfResources, documentPdfOrigin } = await import("./document-pdf-resources");
  const { buildDocumentHtmlFiles } = await import("./document-html-export");
  const { assertDocumentPdfReady, fitDocumentPdfImages } = await import("./document-pdf-ready");
  const { input, labels, step } = await crowdedStep();
  input.theme = "midnight-signal";
  step.annotations.reverse();
  const files = await buildDocumentHtmlFiles(input);
  const printCss = Buffer.from(documentPdfStyles({ ...options, printBackground: false }));
  files["styles.css"] = new Uint8Array(Buffer.concat([files["styles.css"]!, printCss]));
  await withDocumentPdfBrowser(performance.now() + 10000, undefined, async browser => {
    const context = await browser.newContext({ viewport: { width: 700, height: 1000 }, serviceWorkers: "block" });
    await installDocumentPdfResources(context, files);
    const page = await context.newPage();
    await page.emulateMedia({ media: "print" });
    await page.goto(documentPdfOrigin + "/index.html");
    await page.evaluate(() => document.body.classList.add("pdf-paper"));
    await assertDocumentPdfReady(page);
    await fitDocumentPdfImages(page, 720);
    expect(await page.locator(".document-image-callouts .document-image-note").first()
      .evaluate(node => getComputedStyle(node).color)).toBe("rgb(17, 17, 17)");
    const layout = await page.evaluate(() => {
      const image = document.querySelector(".document-annotated-source")!.getBoundingClientRect();
      const notes = [...document.querySelectorAll(".document-image-callouts .document-image-note:not([hidden])")];
      const rows = [...document.querySelectorAll(".document-box")];
      const lines = [...document.querySelectorAll("polyline")];
      return notes.map((note, index) => {
        const rect = note.getBoundingClientRect(), row = rows[index]!.getBoundingClientRect();
        const points = lines[index]!.points;
        return {
          text: note.textContent, top: rect.top, bottom: rect.bottom,
          nextToImage: rect.left > image.right && rect.right < document.body.clientWidth,
          sourceOffset: points[0]!.y + image.top - (row.top + row.height / 2),
          noteOffset: points[2]!.y + image.top - (rect.top + rect.height / 2),
        };
      }).reverse();
    });
    expect(layout.map(note => note.text)).toEqual(labels);
    for (const [index, note] of layout.entries()) {
      expect(note.nextToImage).toBe(true);
      expect(Math.abs(note.sourceOffset)).toBeLessThan(1);
      expect(Math.abs(note.noteOffset)).toBeLessThan(1);
      if (index) expect(note.top).toBeGreaterThan(layout[index - 1]!.bottom);
    }
    await fitDocumentPdfImages(page, 80);
    const height = await page.locator(".document-annotated-source").first().evaluate(node => node.getBoundingClientRect().height);
    expect(height).toBeLessThanOrEqual(80.1);
    expect(await page.locator(".document-note-detail:visible").count()).toBe(labels.length);
    await page.emulateMedia({ media: "screen" });
    await page.setViewportSize({ width: 320, height: 720 });
    await page.reload();
    await page.waitForSelector("figcaption .document-note-detail", { state: "visible" });
    expect(await page.locator(".document-callout-caption-list li").allTextContents()).toEqual(labels);
    expect(await page.locator(".document-note-detail:visible").count()).toBe(labels.length);
    expect(await page.locator(".document-image-callouts .document-image-note:visible").count()).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});

test("missing executable is safe actionable runtime failure; bounded output and cancellation return no PDF", async () => {
  const input = await fixture(), prior = Bun.env.PDF_CHROMIUM_EXECUTABLE;
  Bun.env.PDF_CHROMIUM_EXECUTABLE = "/tmp/ossie-missing-chromium-076";
  try {
    await expect(buildDocumentPdf(input, options)).rejects.toBeInstanceOf(DocumentPdfUnavailableError);
  }
  finally {
    if (prior === undefined)
      delete Bun.env.PDF_CHROMIUM_EXECUTABLE;
    else
      Bun.env.PDF_CHROMIUM_EXECUTABLE = prior;
  }
  await expect(buildDocumentPdf(input, options, {
    ...documentExportLimits({}),
    maxOutputBytes: 1024
  })).rejects.toThrow("limit");
  const controller = new AbortController();
  controller.abort();
  await expect(buildDocumentPdf(input, options, undefined, controller.signal)).rejects.toMatchObject({
    name: "AbortError"
  });
});
test("actual print resource boundary blocks inherited names, credential URLs, foreign requests and unsafe methods", async () => {
  const { chromium } = await import("playwright-core");
  const { installDocumentPdfResources, documentPdfOrigin } = await import("./document-pdf-resources");
  let outboundRequests = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => {
      outboundRequests++;
      return new Response("forbidden");
    }
  });
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    chromiumSandbox: true,
    headless: true,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
    env: {
      PATH: "/usr/bin:/bin",
      LANG: "C.UTF-8",
      LC_ALL: "C.UTF-8",
      TZ: "UTC"
    }
  });
  try {
    const context = await browser.newContext({
      serviceWorkers: "block",
      acceptDownloads: false
    });
    await installDocumentPdfResources(context, {
      "index.html": new TextEncoder().encode("<!doctype html><title>Trusted resource boundary test</title>")
    });
    const page = await context.newPage();
    await page.goto(documentPdfOrigin + "/index.html");
    const proof = await page.evaluate(async ({ origin, foreign }) => {
      const attempt = async (url: string, init?: RequestInit) => {
        try {
          await fetch(url, init);
          return "allowed";
        }
        catch {
          return "blocked";
        }
      };
      return Promise.all([attempt(origin + "/constructor"), attempt(origin + "/toString"), attempt(origin + "/index.html?extra=1"), attempt(origin + "/index.html", {
          method: "POST"
        }), attempt(foreign), attempt(origin.replace("//", "//user:secret@") + "/index.html")]);
    }, {
      origin: documentPdfOrigin,
      foreign: `http://127.0.0.1:${server.port}/outbound`
    });
    expect(proof).toEqual(["blocked", "blocked", "blocked", "blocked", "blocked", "blocked"]);
    expect(outboundRequests).toBe(0);
    expect(await context.cookies()).toEqual([]);
  }
  finally {
    await browser.close();
    server.stop(true);
  }
});
test("actual failed print fonts are rejected even when FontFaceSet.ready resolves", async () => {
  const { chromium } = await import("playwright-core");
  const { installDocumentPdfResources, documentPdfOrigin } = await import("./document-pdf-resources");
  const { assertDocumentPdfReady } = await import("./document-pdf-ready");
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    chromiumSandbox: true,
    headless: true,
    env: {
      PATH: "/usr/bin:/bin",
      LANG: "C.UTF-8",
      LC_ALL: "C.UTF-8",
      TZ: "UTC"
    }
  });
  try {
    const context = await browser.newContext({
      serviceWorkers: "block",
      acceptDownloads: false
    });
    const encode = (text: string) => new TextEncoder().encode(text);
    await installDocumentPdfResources(context, {
      "index.html": encode("<!doctype html><link rel=\"stylesheet\" href=\"styles.css\"><h1>Required font</h1><p>Body</p>"),
      "styles.css": encode("@font-face{font-family:\"Broken\";src:url(\"fonts/broken.woff2\")}body,h1{font-family:\"Broken\"}"),
      "fonts/broken.woff2": encode("not a valid font")
    });
    const page = await context.newPage();
    await page.goto(documentPdfOrigin + "/index.html");
    await page.evaluate(() => document.fonts.ready);
    await expect(assertDocumentPdfReady(page)).rejects.toThrow("font unavailable");
  }
  finally {
    await browser.close();
  }
});
test("native CDP PDF stream output is bounded independently of generated font/media resources", async () => {
  const { withDocumentPdfBrowser } = await import("./document-pdf-browser");
  const { readDocumentPdfStream } = await import("./document-pdf-stream");
  const { installDocumentPdfResources, documentPdfOrigin } = await import("./document-pdf-resources");
  await withDocumentPdfBrowser(performance.now() + 10000, undefined, async (browser, check) => {
    const context = await browser.newContext({
      serviceWorkers: "block",
      acceptDownloads: false
    });
    await installDocumentPdfResources(context, {
      "index.html": new TextEncoder().encode("<!doctype html><h1>Native bounded PDF stream</h1><p>Small resources, complete generated PDF.</p>")
    });
    const page = await context.newPage();
    await page.goto(documentPdfOrigin + "/index.html");
    const cdp = await context.newCDPSession(page);
    const result = await cdp.send("Page.printToPDF", {
      transferMode: "ReturnAsStream"
    });
    expect(result.stream).toBeDefined();
    await expect(readDocumentPdfStream(cdp, result.stream!, 1024, check)).rejects.toThrow("limit");
  });
});
async function ownedCleanupCase(action: "abort" | "deadline") {
  const { mkdtemp, writeFile, readFile, rm, stat } = await import("node:fs/promises");
  const { withDocumentPdfBrowser } = await import("./document-pdf-browser");
  const { installDocumentPdfResources, documentPdfOrigin } = await import("./document-pdf-resources");
  const directory = await mkdtemp("/tmp/ossie-pdf-cleanup-076-");
  const executable = directory + "/chromium", prior = Bun.env.PDF_CHROMIUM_EXECUTABLE;
  await writeFile(executable, `#!/bin/sh\nprintf '%s\\n' "$$" > '${directory}/pid'\nprintf '%s\\n' "$@" > '${directory}/args'\nexec /usr/bin/chromium "$@"\n`, {
    mode: 448
  });
  Bun.env.PDF_CHROMIUM_EXECUTABLE = executable;
  const controller = new AbortController();
  let printingStarted = false;
  try {
    const operation = withDocumentPdfBrowser(performance.now() + (action === "deadline" ? 1000 : 10000), controller.signal, async (browser) => {
      const context = await browser.newContext({
        serviceWorkers: "block",
        acceptDownloads: false
      });
      const html = "<!doctype html><style>.page{break-after:page}</style>" + Array.from({
        length: 1000
      }, (_, index) => `<div class="page">Owned native printing page ${index}</div>`).join("");
      await installDocumentPdfResources(context, {
        "index.html": new TextEncoder().encode(html)
      });
      const page = await context.newPage();
      await page.goto(documentPdfOrigin + "/index.html");
      const cdp = await context.newCDPSession(page);
      if (action === "deadline") {
        await page.waitForTimeout(10000);
        return;
      }
      printingStarted = true;
      const print = cdp.send("Page.printToPDF", {
        transferMode: "ReturnAsStream"
      });
      const timer = setTimeout(() => controller.abort(), 10);
      try {
        await print;
      }
      finally {
        clearTimeout(timer);
      }
    });
    if (action === "abort")
      await expect(operation).rejects.toMatchObject({
        name: "AbortError"
      });
    else
      await expect(operation).rejects.toMatchObject({
        name: "Error",
        status: 503
      });
    if (action === "abort")
      expect(printingStarted).toBe(true);
    const pid = (await readFile(directory + "/pid", "utf8")).trim();
    const args = await readFile(directory + "/args", "utf8");
    expect(args).not.toContain("--no-sandbox");
    expect(args).toContain("--host-resolver-rules=MAP * ~NOTFOUND");
    const profile = /^--user-data-dir=(.+)$/m.exec(args)![1]!;
    expect(await Bun.file(`/proc/${pid}/cmdline`).exists()).toBe(false);
    await expect(stat(profile)).rejects.toMatchObject({
      code: "ENOENT"
    });
  }
  finally {
    if (prior === undefined)
      delete Bun.env.PDF_CHROMIUM_EXECUTABLE;
    else
      Bun.env.PDF_CHROMIUM_EXECUTABLE = prior;
    await rm(directory, {
      force: true,
      recursive: true
    });
  }
}
test("abort during actual native printing awaits owned process/profile cleanup", () => ownedCleanupCase("abort"));
test("browser deadline awaits owned process/profile cleanup", () => ownedCleanupCase("deadline"));
test("PDF first-frame and compact image preparation preserve originals and bound printable resolution", async () => {
  const { prepareDocumentPdfImages } = await import("./document-pdf-images");
  const input = await fixture();
  const width = 100, height = 50;
  const pixels = Buffer.concat([Buffer.alloc(width * height * 3, 30), Buffer.alloc(width * height * 3, 180)]);
  const gif = await sharp(pixels, {
    raw: {
      width,
      height: height * 2,
      channels: 3,
      pageHeight: height
    }
  }).gif({
    delay: [70, 130],
    keepDuplicateFrames: true
  }).toBuffer();
  input.assets = [{
      ...input.assets[0]!,
      mimeType: "image/gif",
      bytes: gif
    }];
  const prepared = await prepareDocumentPdfImages(input, options, documentExportLimits({}), performance.now() + 10000);
  expect(prepared.animated).toBe(true);
  const metadata = await sharp(prepared.input.assets[0]!.bytes).metadata();
  expect(metadata.pages ?? 1).toBe(1);
  const frame = await sharp(prepared.input.assets[0]!.bytes).raw().toBuffer();
  expect([...frame.subarray(0, 3)]).toEqual([30, 30, 30]);
  expect(Buffer.from(input.assets[0]!.bytes)).toEqual(gif);
  const large = await sharp({
    create: {
      width: 1920,
      height: 1080,
      channels: 4,
      background: "#f753a4"
    }
  }).png().toBuffer();
  input.assets = [{
      ...input.assets[0]!,
      mimeType: "image/png",
      width: 1920,
      height: 1080,
      bytes: large
    }];
  const compact = await prepareDocumentPdfImages(input, {
    ...options,
    imageQuality: "compact"
  }, documentExportLimits({}), performance.now() + 10000);
  expect(compact.input.assets[0]!.width).toBeLessThanOrEqual(1076);
  expect(compact.input.assets[0]!.height).toBeLessThanOrEqual(605);
  expect(Buffer.from(input.assets[0]!.bytes)).toEqual(large);
});
test("actual print layout fits tall cropped and uncropped screenshots with aligned source-normalized marks", async () => {
  const { withDocumentPdfBrowser } = await import("./document-pdf-browser");
  const { installDocumentPdfResources, documentPdfOrigin } = await import("./document-pdf-resources");
  const { buildDocumentHtmlFiles } = await import("./document-html-export");
  const { assertDocumentPdfReady, fitDocumentPdfImages } = await import("./document-pdf-ready");
  const input = await fixture();
  const source = await sharp({
    create: {
      width: 400,
      height: 2400,
      channels: 4,
      background: "#f753a4"
    }
  }).png().toBuffer();
  input.assets = [{
      ...input.assets[0]!,
      width: 400,
      height: 2400,
      bytes: source
    }];
  const step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step")
    throw new Error("fixture");
  const annotations = [{
      id: "arrow",
      type: "arrow" as const,
      x: 0.1,
      y: 0.2,
      endX: 0.9,
      endY: 0.8,
      label: "Aligned arrow"
    }];
  input.draft.sections[0]!.blocks = [{
      ...step,
      crop: undefined,
      annotations
    }, {
      ...step,
      id: "cropped",
      crop: {
        x: 0.1,
        y: 0.1,
        width: 0.8,
        height: 0.5
      },
      annotations
    }];
  const files = await buildDocumentHtmlFiles(input);
  await withDocumentPdfBrowser(performance.now() + 10000, undefined, async (browser) => {
    const context = await browser.newContext({
      viewport: {
        width: 700,
        height: 1000
      },
      serviceWorkers: "block",
      acceptDownloads: false
    });
    await installDocumentPdfResources(context, files);
    const page = await context.newPage();
    await page.emulateMedia({
      media: "print"
    });
    await page.goto(documentPdfOrigin + "/index.html");
    await assertDocumentPdfReady(page);
    await fitDocumentPdfImages(page, 300);
    const measurements = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".document-annotated-source")].map(source => {
      const image = source.querySelector("img")!, line = source.querySelector("line")!, svg = source.querySelector("svg")!;
      const view = source.parentElement!.classList.contains("document-crop-viewport") ? source.parentElement! : source;
      const box = source.getBoundingClientRect(), picture = image.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        imageWidth: picture.width,
        imageHeight: picture.height,
        viewportHeight: view.getBoundingClientRect().height,
        x1: Number(line.getAttribute("x1")),
        y1: Number(line.getAttribute("y1")),
        svgWidth: svg.viewBox.baseVal.width,
        svgHeight: svg.viewBox.baseVal.height
      };
    }));
    expect(measurements).toHaveLength(2);
    for (const measurement of measurements) {
      expect(measurement.viewportHeight).toBeLessThanOrEqual(300.1);
      expect(measurement.imageWidth).toBeCloseTo(measurement.width, 1);
      expect(measurement.imageHeight).toBeCloseTo(measurement.height, 1);
      expect(measurement.width / measurement.height).toBeCloseTo(1 / 6, 3);
      expect(measurement.x1).toBeCloseTo(measurement.svgWidth * 0.1, 3);
      expect(measurement.y1).toBeCloseTo(measurement.svgHeight * 0.2, 3);
    }
  });
});

test("native pagination keeps a short Step title and screenshot together and retains its source with the figure", async () => {
  const input = await fixture();
  input.options.includeContents = false;
  const first = input.draft.sections[0]!.blocks[0];
  if (first.type !== "step") throw new Error("fixture");
  first.body = {
    type: "doc",
    content: Array.from({ length: 12 }, (_, index) => ({
      type: "paragraph" as const,
      content: [{ type: "text" as const, text: `Flow paragraph ${index + 1}. ${"Body content ".repeat(10)}` }],
    })),
  };
  first.annotations = [];
  input.draft.sections[0]!.blocks.push({
    ...first,
    id: "second",
    title: "Short screenshot Step",
    body: { type: "doc", content: [] },
    crop: undefined,
    annotations: [{ id: "caption", type: "box", x: .1, y: .1, width: .2, height: .2, label: "Second screenshot caption" }],
  });
  const result = await buildDocumentPdf(input, {
    ...options, pageSize: "letter", orientation: "landscape", includeCover: false,
    imageQuality: "compact", printBackground: false,
  });
  const proof = await inspect(result.bytes);
  const pages = proof.text.split("\f");
  const titlePage = pages.findIndex(page => page.includes("Short screenshot Step"));
  const captionPage = pages.findIndex(page => page.includes("Second screenshot caption"));
  expect(titlePage).toBeGreaterThanOrEqual(0);
  expect(captionPage).toBe(titlePage);
  expect(pages[captionPage]).toContain("Source page");
  const images = Bun.spawn(["pdfimages", "-list", "-"], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  images.stdin.write(result.bytes);
  images.stdin.end();
  const imageList = await new Response(images.stdout).text();
  expect(await images.exited).toBe(0);
  const imagePages = [...imageList.matchAll(/^\s*(\d+)\s+\d+\s+image\s/gm)].map(match => Number(match[1]));
  expect(imagePages.at(-1)).toBe(titlePage + 1);
});

test("actual Midnight PDF paper mode prints a white canvas and dark readable text while preserving screenshot pixels", async () => {
  const input = await fixture();
  const asset = input.assets[0]!;
  asset.width = 320;
  asset.height = 160;
  asset.bytes = await sharp({ create: { width: 320, height: 160, channels: 3, background: "#f753a4" } }).png().toBuffer();
  input.theme = "midnight-signal";
  input.options.includeContents = false;
  input.options.includeCaptions = false;
  const step = input.draft.sections[0]!.blocks[0];
  if (step.type !== "step") throw new Error("fixture");
  step.crop = undefined;
  step.annotations = [];
  input.draft.sections[0]!.blocks = [step];
  const render = async (printBackground: boolean) => {
    const pdf = await buildDocumentPdf(input, { ...options, includeCover: false, printBackground });
    const process = Bun.spawn(["pdftoppm", "-png", "-singlefile", "-f", "1", "-r", "72", "-"], {
      stdin: "pipe", stdout: "pipe", stderr: "pipe",
    });
    process.stdin.write(pdf.bytes);
    process.stdin.end();
    const png = await new Response(process.stdout).arrayBuffer();
    expect(await process.exited).toBe(0);
    return sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  };
  const paper = await render(false), themed = await render(true);
  const sample = (image: typeof paper, x: number, y: number) => [...image.data.subarray((y * image.info.width + x) * 3, (y * image.info.width + x) * 3 + 3)];
  expect(sample(paper, Math.floor(paper.info.width / 2), paper.info.height - 90)).toEqual([255, 255, 255]);
  expect(Math.max(...sample(themed, Math.floor(themed.info.width / 2), themed.info.height - 90))).toBeLessThan(80);
  const count = (image: typeof paper, predicate: (red: number, green: number, blue: number) => boolean, maxY = image.info.height) => {
    let result = 0;
    for (let y = 40; y < maxY; y++) {
      for (let x = 40; x < image.info.width - 40; x++) {
        const offset = (y * image.info.width + x) * 3;
        if (predicate(image.data[offset]!, image.data[offset + 1]!, image.data[offset + 2]!)) result++;
      }
    }
    return result;
  };
  expect(count(paper, (r, g, b) => Math.max(r, g, b) < 80, 160)).toBeGreaterThan(200);
  expect(count(themed, (r, g, b) => Math.min(r, g, b) > 200, 160)).toBeGreaterThan(200);
  for (const image of [paper, themed]) {
    expect(count(image, (r, g, b) => Math.abs(r - 247) < 4 && Math.abs(g - 83) < 4 && Math.abs(b - 164) < 4)).toBeGreaterThan(10000);
  }
});

test('native tagged PDF preserves the selected saved content language', async () => {
  const input=await fixture();
  input.draft.locale='hi-IN';
  const result=await buildDocumentPdf(input,options);
  expect(Buffer.from(result.bytes).toString('latin1')).toMatch(/\/Lang\s*\(hi-IN\)/);
  expect(input.draft.locale).toBe('hi-IN');
});

test('native PDF includes the authored cover image only when Include cover is selected', async () => {
  const input=await fixture();
  const bytes=await sharp({create:{width:120,height:60,channels:4,background:'#3556be'}}).png().toBuffer();
  input.assets.push({id:'cover-only',mimeType:'image/png',width:120,height:60,bytes});
  input.draft.cover={assetId:'cover-only',altText:'Authored cover'};
  async function imageList(pdf:Uint8Array){
    const process=Bun.spawn(['pdfimages','-list','-'],{stdin:'pipe',stdout:'pipe',stderr:'pipe'});
    process.stdin.write(pdf);process.stdin.end();
    const output=await new Response(process.stdout).text();
    if(await process.exited!==0)throw new Error('PDF image inspection failed');
    return output;
  }
  const included=await imageList((await buildDocumentPdf(input,options)).bytes);
  const excluded=await imageList((await buildDocumentPdf(input,{...options,includeCover:false})).bytes);
  expect(included).toMatch(/\s120\s+60\s/);
  expect(excluded).not.toMatch(/\s120\s+60\s/);
  expect(included).toMatch(/\s100\s+50\s/);
  expect(excluded).toMatch(/\s100\s+50\s/);
  expect(input.assets.at(-1)!.bytes).toEqual(bytes);
});

test('native PDF preserves a compound authored icon and searchable title without mutating the selected copy', async () => {
  const input=await fixture();input.draft.icon='👩🏽‍💻';
  const before=JSON.stringify(input.draft);
  const pdf=await buildDocumentPdf(input,options);
  const process=Bun.spawn(['pdftotext','-','-'],{stdin:'pipe',stdout:'pipe',stderr:'pipe'});
  process.stdin.write(pdf.bytes);process.stdin.end();
  const text=await new Response(process.stdout).text();
  expect(await process.exited).toBe(0);
  expect(text).toContain('👩🏽‍💻');expect(text).toContain('PDF Café');
  expect(JSON.stringify(input.draft)).toBe(before);
});
