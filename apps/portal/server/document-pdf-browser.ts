import { chromium, type Browser } from "playwright-core";
import { DocumentPdfTimeoutError, DocumentPdfUnavailableError } from "./document-pdf-errors";

/** Deadline/cancellation waits for Playwright's process exit and private-profile cleanup.
 * Playwright permits up to 30 seconds of graceful cleanup before force-killing its own process. */
export async function withDocumentPdfBrowser<T>(deadline: number, signal: AbortSignal | undefined, run: (browser: Browser, check: () => void) => Promise<T>): Promise<T> {
  let browser: Browser | undefined, closing: Promise<void> | undefined, expired = false;
  const close = () => browser ? closing ??= browser.close() : Promise.resolve();
  const check = () => {
    signal?.throwIfAborted();
    if (expired || performance.now() >= deadline) throw new DocumentPdfTimeoutError();
  };
  check();
  const cancel = () => { void close().catch(() => {}); };
  const timer = setTimeout(() => { expired = true; cancel(); }, Math.max(1, deadline - performance.now()));
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    try {
      browser = await chromium.launch({
        executablePath: Bun.env.PDF_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
        chromiumSandbox: true, headless: true,
        timeout: Math.max(1, Math.floor(deadline - performance.now())),
        args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
        // Application credentials, tenant origins and portal settings never enter Chromium.
        env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8", LC_ALL: "C.UTF-8", TZ: "UTC" },
      });
    } catch {
      check();
      throw new DocumentPdfUnavailableError();
    }
    check();
    const result = await run(browser, check);
    check();
    return result;
  } catch (error) {
    check();
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
    await close();
  }
}
