import type { Page } from "playwright-core";

/** FontFaceSet.ready alone also resolves after failed fonts; selected families must load. */
export async function assertDocumentPdfReady(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
    const stylesheet = [...document.styleSheets].find(sheet => sheet.href === location.origin + "/styles.css");
    if (!stylesheet || !stylesheet.cssRules.length) throw new Error("Required print stylesheet unavailable");
    const faces = [...document.fonts];
    if (faces.some(face => face.status === "error")) throw new Error("Required print font unavailable");
    const family = (element: Element) => getComputedStyle(element).fontFamily.split(",")[0]!.trim().replace(/^["']|["']$/g, "");
    const expected = new Set([family(document.body), family(document.querySelector("h1")!)]);
    if ([...expected].some(name => !faces.some(face => face.family.replace(/^["']|["']$/g, "") === name && face.status === "loaded"))) throw new Error("Required print font unavailable");
  });
}

/** Width and natural aspect stay coupled, so tall images and SVG overlays never letterbox. */
export async function fitDocumentPdfImages(page: Page, maxHeight: number) {
  await page.evaluate(async ({ maxHeight, pixelsPerCssPixel }) => {
    for (const source of document.querySelectorAll<HTMLElement>(".document-annotated-source")) {
      const image = source.querySelector("img")!;
      const crop = source.parentElement!.classList.contains("document-crop-viewport");
      const viewport = crop ? source.parentElement! : source;
      const bounds = viewport.getBoundingClientRect();
      const ratio = crop ? bounds.width / bounds.height : image.naturalWidth / image.naturalHeight;
      if (!Number.isFinite(ratio) || ratio <= 0) throw new Error("Invalid screenshot layout");
      // Use only the pixels visible after cropping. Clamping the viewport width
      // retains its aspect and keeps normalized marks aligned with the image.
      const visiblePixels = crop ? image.naturalWidth * bounds.width / source.getBoundingClientRect().width : image.naturalWidth;
      const frame = viewport.closest<HTMLElement>(".document-annotated-stage") ?? viewport;
      const noteSpace = parseFloat(getComputedStyle(frame).paddingRight);
      const width = Math.min(bounds.width, maxHeight * ratio, visiblePixels / pixelsPerCssPixel);
      // A narrower frame recalculates the notes column. If that column then
      // collapses, its old width would enlarge the screenshot past the limit.
      if (noteSpace && width < bounds.width) {
        frame.dataset.compactNotes = "true";
        frame.style.paddingRight = "0px";
      }
      frame.style.width = (width < bounds.width ? width : width + noteSpace) + "px";
      frame.classList.add("pdf-image-wrapper");
    }
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }, { maxHeight, pixelsPerCssPixel: 120 / 96 });
}

/** Group only Steps that fit a page; longer bodies and captions remain fragmentable. */
export async function groupDocumentPdfSteps(page: Page, printableHeight: number) {
  await page.evaluate(printableHeight => {
    for (const article of document.querySelectorAll<HTMLElement>("article")) {
      const figure = article.querySelector<HTMLElement>(":scope > figure");
      const source = figure?.nextElementSibling;
      if (figure && source?.tagName === "P" && source.querySelector("a")) {
        source.classList.add("pdf-source-link");
        figure.append(source);
      }
      // Include the Step's margins when deciding whether avoiding a break is feasible.
      const style = getComputedStyle(article);
      const height = article.getBoundingClientRect().height
        + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
      if (height <= printableHeight) article.classList.add("pdf-short-step");
    }
  }, printableHeight);
}
