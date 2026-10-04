import type { CDPSession } from "playwright-core";
import { DocumentExportLimitError } from "./document-export-limits";

/** Each CDP read requests 64KiB; encoded responses and decoded aggregate are fenced. */
export async function readDocumentPdfStream(cdp: CDPSession, handle: string, maxBytes: number, check: () => void) {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      check();
      const chunk = await cdp.send("IO.read", { handle, size: 65536 });
      check();
      if (chunk.data.length > 90000) throw new DocumentExportLimitError();
      const bytes = Buffer.from(chunk.data, chunk.base64Encoded ? "base64" : "utf8");
      size += bytes.byteLength;
      if (size > maxBytes) throw new DocumentExportLimitError();
      chunks.push(bytes);
      if (chunk.eof) break;
    }
  } finally { await cdp.send("IO.close", { handle }).catch(() => {}); }
  check();
  return new Uint8Array(Buffer.concat(chunks, size));
}
