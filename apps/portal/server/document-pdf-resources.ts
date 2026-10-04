import type { BrowserContext } from "playwright-core";
export const documentPdfOrigin = "http://ossie-pdf.invalid";

/** The print browser has no file/network fallback, even for inherited object property names. */
export async function installDocumentPdfResources(context: BrowserContext, files: Record<string, Uint8Array>) {
  let failed = false;
  const required = (value: string) => {
    const url = new URL(value);
    return url.origin === documentPdfOrigin && Object.hasOwn(files, url.pathname.slice(1));
  };
  context.on("requestfailed", request => { if (required(request.url())) failed = true; });
  context.on("response", response => { if (required(response.url()) && response.status() !== 200) failed = true; });
  await context.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname.slice(1);
    if (request.method() !== "GET" || url.origin !== documentPdfOrigin || url.username || url.password || url.search || !Object.hasOwn(files, path)) {
      await route.abort("blockedbyclient");
      return;
    }
    const extension = path.split(".").pop();
    const mime = extension === "html" ? "text/html; charset=utf-8" : extension === "css" ? "text/css; charset=utf-8" : extension === "js" ? "text/javascript; charset=utf-8" : extension === "woff2" ? "font/woff2" : extension === "png" ? "image/png" : extension === "jpg" ? "image/jpeg" : extension === "gif" ? "image/gif" : extension === "webp" ? "image/webp" : "application/octet-stream";
    await route.fulfill({ status: 200, body: Buffer.from(files[path]!), headers: { "Content-Type": mime, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  });
  return { failed: () => failed };
}
