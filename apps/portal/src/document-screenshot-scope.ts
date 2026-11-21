import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";

export async function checkDocumentScreenshotScope(contentId: string, projectId: string, generation: number): Promise<"allowed" | "stale" | "denied"> {
  try {
    const { content } = await api<ContentReceipt>(`/api/contents/${encodeURIComponent(contentId)}`);
    if (content.id !== contentId || content.projectId !== projectId || content.kind !== "document") return "denied";
    return content.generation === generation ? "allowed" : "stale";
  } catch (failure) {
    if (failure instanceof ApiError && [401, 403, 404, 410].includes(failure.status)) return "denied";
    throw failure;
  }
}
