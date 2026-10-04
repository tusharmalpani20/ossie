import {
  documentPublicationReadiness, validateDocumentPublicationOperation,
  validateDemoPublicationOperation, validateProjectLinkTargets,
  type ProjectLinkTarget, type DocumentPublication, type DemoPublication,
} from "@ossie/shared";
import { demoPublicationRequest, type DemoPublicationRequest } from "./demo-publication-response";
import { verifyPrivateDemoPublicationDetail } from "./private-demo-publication";
import { validatePublishedDocumentDraft } from "./public-document-reader";
import { publicationDraftDigest } from "./document-publication-source";

export type VerifiedLinkDuplicateTarget =
  | { kind: "document"; descriptor: ProjectLinkTarget; publication: DocumentPublication }
  | { kind: "demo"; descriptor: ProjectLinkTarget; publication: DemoPublication };
export type LinkDuplicateTargetDeadline = (expire: () => void) => () => void;
const deadline: LinkDuplicateTargetDeadline = expire => {
  const timer = setTimeout(expire, 30_000);
  return () => clearTimeout(timer);
};
const invalid = () => new Error("The selected published copy could not be confirmed. Review this target again.");
const closed = () => new Error("The selected published copy read was closed or timed out. Retry this target.");

async function wait<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    void pending.catch(() => {});
    throw closed();
  }
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(closed());
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    const value = await Promise.race([pending, cancelled]);
    if (signal.aborted) throw closed();
    return value;
  } finally { signal.removeEventListener("abort", abort); }
}

function descriptor(value: ProjectLinkTarget): ProjectLinkTarget {
  // Reuse the strict descriptor grammar without treating discovery as verification.
  const receipt = validateProjectLinkTargets({
    projectId: value?.content?.projectId, canManage: false,
    kind: "all", q: "", page: 1, pageSize: 25, total: 1, items: [value],
  });
  if (!receipt) throw invalid();
  return receipt.items[0]!;
}

/** One bounded GET verifies canonical bytes; native-state/media integrity remains server-authoritative. */
export async function readLinkDuplicateTarget(
  selected: ProjectLinkTarget,
  signal: AbortSignal,
  request: DemoPublicationRequest = demoPublicationRequest,
  startDeadline: LinkDuplicateTargetDeadline = deadline,
): Promise<VerifiedLinkDuplicateTarget> {
  if (signal.aborted) throw closed();
  const frozen = descriptor(selected);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const cancelDeadline = startDeadline(abort);
  const current = controller.signal;
  try {
    if (current.aborted) throw closed();
    const raw: unknown = await wait(request(
      `/api/contents/${frozen.content.id}/publications/${frozen.publication.id}`,
      undefined, { signal: current },
    ), current);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)
      || Object.getPrototypeOf(raw) !== Object.prototype
      || Reflect.ownKeys(raw).length !== 2
      || !Object.hasOwn(raw, "publication") || !Object.hasOwn(raw, "draft")) throw invalid();
    const detail = raw as { publication: unknown; draft: unknown };
    const envelope = { operationId: "00000000-0000-0000-0000-000000000000", publication: detail.publication };
    const publication = frozen.content.kind === "document"
      ? validateDocumentPublicationOperation(envelope).publication
      : validateDemoPublicationOperation(envelope).publication;
    if (publication.id !== frozen.publication.id || publication.contentId !== frozen.content.id
      || publication.projectId !== frozen.content.projectId || publication.kind !== frozen.content.kind
      || publication.publishedAt !== frozen.publication.publishedAt) throw invalid();
    if (publication.kind === "demo") {
      const verified = await wait(verifyPrivateDemoPublicationDetail(raw, current, publication), current);
      return { kind: "demo", descriptor: frozen, publication: verified.publication };
    }
    const draft = validatePublishedDocumentDraft(detail.draft);
    if (draft.title !== publication.title || draft.summary !== publication.summary) throw invalid();
    const counts = documentPublicationReadiness(draft).counts;
    for (const key of ["sectionCount", "blockCount", "stepCount", "mediaCount"] as const) {
      if (publication[key] !== counts[key]) throw invalid();
    }
    const digest = await wait(publicationDraftDigest(JSON.stringify(draft)), current);
    if (digest !== publication.source.draftDigest) throw invalid();
    return { kind: "document", descriptor: frozen, publication };
  } finally {
    cancelDeadline();
    signal.removeEventListener("abort", abort);
  }
}
