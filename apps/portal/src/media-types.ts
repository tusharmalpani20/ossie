import { ApiError } from "./api";
export type MediaAsset = {
  id: string;
  projectId: string;
  filename: string;
  title: string;
  altText: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
  sourceType: string;
  sourceAssetId?: string | null;
  source?: { id: string; title: string } | null;
  creator: { id: string; name: string };
  createdAt: string;
  revision: number;
  usageCount: number;
};
export type MediaPage = {
  items: MediaAsset[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
  maxFileBytes: number;
};
export const mediaBytes = (bytes: number) =>
  bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MiB`
    : `${Math.ceil(bytes / 1024)} KiB`;
export const mediaError = (failure: unknown) =>
  failure instanceof Error ? failure.message : "The request failed. Try again.";
export const mediaUnknown = (failure: unknown) =>
  !(failure instanceof ApiError) || !failure.status || failure.status >= 500;
export const mediaDenied = (failure: unknown) =>
  failure instanceof ApiError && [401, 403, 404].includes(failure.status);
export const mediaUUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const mediaOrigin = (sourceType: string) =>
  sourceType === "derivative"
    ? "True Redaction derivative"
    : sourceType === "capture"
      ? "Browser capture"
      : "Manual upload";

export function mediaFilterDescription(query: string, filterLabel: string | null): string {
  return [query ? `Search “${query}”` : null, filterLabel ? `Filter: ${filterLabel}` : null]
    .filter(Boolean).join(" · ");
}
