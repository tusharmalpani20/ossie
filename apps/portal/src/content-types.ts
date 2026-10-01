import type { Draft, DraftKind } from "@ossie/shared";
import { ApiError } from "./api";
export type ContentSummary = {
  id: string;
  organizationId: string;
  projectId: string;
  kind: DraftKind;
  title: string;
  summary: string;
  status: "draft";
  revision: number;
  generation: number;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string };
  updatedBy: { id: string; name: string };
  sectionCount?: number;
  stepCount?: number;
  chapterCount?: number;
  screenCount?: number;
};
export type ContentPage = {
  items: ContentSummary[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
export type ContentReceipt = {
  content: ContentSummary;
  draft: Draft;
  recovered?: boolean;
};
export const contentUUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const contentError = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";
export const contentUnknown = (error: unknown) =>
  !(error instanceof ApiError) || !error.status || error.status >= 500;
export const contentDenied = (error: unknown) =>
  error instanceof ApiError && [401, 403, 404].includes(error.status);
export function storedContentOperation(key: string): string | null {
  try {
    const value = sessionStorage.getItem(key);
    if (value && contentUUID.test(value)) return value;
    if (value) sessionStorage.removeItem(key);
  } catch {}
  return null;
}
export const contentCount = (item: ContentSummary) =>
  item.kind === "document"
    ? `${item.stepCount ?? 0} step${item.stepCount === 1 ? "" : "s"}`
    : `${item.screenCount ?? 0} screen${item.screenCount === 1 ? "" : "s"}`;
