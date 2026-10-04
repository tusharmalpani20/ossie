import { DOCUMENT_EXPORT_MAX_RESPONSE_BYTES } from "@ossie/shared";
export type DocumentExportLimits = {
  maxAssets: number;
  maxInputBytes: number;
  maxOutputBytes: number;
  maxConcurrent: number;
};
export function documentExportLimits(env: Record<string, string | undefined> = process.env): DocumentExportLimits {
  const number = (name: string, fallback: number, max: number) => {
    const raw = env[name];
    if (raw === undefined)
      return fallback;
    if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > max)
      throw new Error(`Invalid ${name}`);
    return Number(raw);
  };
  return {
    maxAssets: number("EXPORT_MAX_ASSETS", 256, 4096),
    maxInputBytes: number("EXPORT_MAX_INPUT_BYTES", 64 * 1024 ** 2, 512 * 1024 ** 2),
    maxOutputBytes: number("EXPORT_MAX_OUTPUT_BYTES", 96 * 1024 ** 2, DOCUMENT_EXPORT_MAX_RESPONSE_BYTES),
    maxConcurrent: number("EXPORT_MAX_CONCURRENT", 2, 16)
  };
}
export class DocumentExportLimitError extends Error {
  constructor() {
    super("This Document exceeds the configured export size limit.");
  }
}
