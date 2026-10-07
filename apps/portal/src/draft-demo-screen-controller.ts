import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  canonicalInitialDemoScreen,
  copiedDemoScreen,
  canonicalDemoScreenProposal,
  initialDemoScreen,
  initialDemoCard,
  validateDemoCardInput,
  type DemoCardInput,
  validateDemoScreenPlacement,
  demoScreenRecords,
  demoScreenPlacement,
  decodeDraft,
  type DemoScreen,
  type DemoOverlay,
  type DemoScreenInput,
  type DemoScreenPlacement,
  type DemoScreenProposal,
  type DemoScreenOperation,
  type DemoScreenStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
export type DemoScreenHistory = Omit<
  DemoScreenOperation,
  "sourceOperationId"
> & { sourceOperationId: string };
import type { StructureView } from "./draft-structure-controller";

const initial: StructureView = {
  pending: false,
  unknown: false,
  conflict: false,
  error: "",
};
async function digest(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
/** Each copied Overlay retains its own authoring containers, rather than Guide-only prose. */
function copiedOverlayContainers(map:Y.Map<unknown>,overlay:DemoOverlay):boolean{
  const text=(key:string)=>map.get(key) instanceof Y.Text&&!(map.get(key) instanceof Y.XmlText);
  if(map.get('id')!==overlay.id||map.get('type')!==overlay.type||!text('title'))return false;
  if(overlay.type==='guide')return text('body')&&text('accessibleText')&&map.get('point') instanceof Y.Map&&map.get('destination') instanceof Y.Map;
  if(!(map.get('rect') instanceof Y.Map))return false;
  if(overlay.type==='cta')return text('accessibleText')&&map.get('destination') instanceof Y.Map;
  if(overlay.type==='highlight')return text('tooltip');
  const body=map.get('body');
  return body instanceof Y.XmlFragment&&!(body instanceof Y.XmlElement);
}
function samePlacement(a: DemoScreenPlacement, b: DemoScreenPlacement) {
  return (
    a.chapterId === b.chapterId &&
    a.previousScreenId === b.previousScreenId &&
    a.nextScreenId === b.nextScreenId
  );
}

/** Screen change has strict immutable receipts and GET-only uncertain recovery. */
export class DraftDemoScreenController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string;
    projectId: string;
    proposal: DemoScreenProposal;
    expectedDigest: string | null;
    dimensions: { width: number; height: number } | null;
    duplicate: { source: DemoScreen; occupiedIds: string[] } | null;
    cardOccupiedIds: string[] | null;
    resolve: (operation: DemoScreenOperation) => void;
    reject: (reason: Error) => void;
  } | null = null;
  constructor(
    private readonly contentId: string,
    private readonly generation: number,
    private readonly doc: Y.Doc,
    private readonly provider: HocuspocusProvider,
    private readonly changed: () => void,
    private readonly authority: () => Promise<void>,
    private readonly allowed: () => boolean,
    private readonly flush: () => Promise<void>,
    private readonly request: typeof api = api,
    private readonly denied: () => void = () => {},
    private readonly roomCurrent: () => boolean = allowed,
    private readonly olderGeneration: () => void = () => {},
  ) {}
  private publish() {
    if (this.active) this.changed();
  }
  private path(id: string) {
    return `/api/contents/${this.contentId}/demo-screen-operations/${id}`;
  }
  private async accept(
    value: DemoScreenStatus,
    attempt: NonNullable<DraftDemoScreenController["attempt"]>,
  ) {
    if (!this.active || this.attempt !== attempt) return;
    if (
      value.content.id !== this.contentId ||
      value.content.projectId !== attempt.projectId ||
      value.content.kind !== "demo" ||
      !Number.isSafeInteger(value.content.revision) ||
      !Number.isSafeInteger(value.content.generation) ||
      value.content.generation < 1 ||
      value.content.revision < 1
    )
      throw new Error("The Screen change result is unavailable.");
    if (value.content.generation !== this.generation) this.olderGeneration();
    const operation = value.operation;
    if (operation === null) {
      if (value.content.generation !== this.generation) {
        this.olderGeneration();
        await this.authority();
        throw new Error(
          "Check this Screen change in its original Draft before reopening.",
        );
      }
      this.attempt = null;
      this.view = {
        ...initial,
        conflict: true,
        error:
          "This operation has no saved receipt. Review the current position before another explicit Screen change.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    const proposal = attempt.proposal;
    const cardInput = proposal.action === "create" && proposal.screen && "cardKind" in proposal.screen ? proposal.screen : null;
    const receiptKeys = [
      "operationId",
      "action",
      "screenId",
      "placement",
      "screenDigest",
      "sourceOperationId",
      "generation",
      "revision",
      ...(proposal.action === "duplicate" ? ["duplicateSource"] : []),
      ...(cardInput ? ["cardSource"] : []),
    ];
    const placementKeys = ["chapterId", "previousScreenId", "nextScreenId"];
    if (
      Object.keys(operation).length !== receiptKeys.length ||
      receiptKeys.some((key) => !Object.hasOwn(operation, key)) ||
      !operation.placement ||
      Object.keys(operation.placement).length !== placementKeys.length ||
      placementKeys.some((key) => !Object.hasOwn(operation.placement, key))
    )
      throw new Error(
        "The Screen change receipt shape could not be confirmed.",
      );
    if (
      operation.operationId !== attempt.id ||
      operation.generation !== this.generation ||
      operation.action !== proposal.action ||
      operation.sourceOperationId !== proposal.sourceOperationId ||
      (proposal.action !== "duplicate" && proposal.screenId !== null &&
        operation.screenId !== proposal.screenId) ||
      !samePlacement(operation.placement, proposal.placement) ||
      !Number.isSafeInteger(operation.revision) ||
      operation.revision < 1 ||
      (proposal.expectedRevision !== null &&
        operation.revision !== proposal.expectedRevision + 1) ||
      !/^[0-9a-f]{64}$/.test(operation.screenDigest)
    )
      throw new Error("The Screen change receipt could not be confirmed.");
    let expectedDigest: string;
    if (proposal.action === "duplicate") {
      const source = operation.duplicateSource, frozen = attempt.duplicate;
      if (!source || !frozen || Object.keys(source).length !== 3 ||
          !["screenId", "screenDigest", "guideIds"].every(key => Object.hasOwn(source, key)) ||
          source.screenId !== proposal.screenId || source.screenId !== frozen.source.id ||
          source.screenDigest !== attempt.expectedDigest || !Array.isArray(source.guideIds) ||
          [operation.screenId, ...source.guideIds].some(id => frozen.occupiedIds.includes(id)))
        throw new Error("The immutable duplication source could not be confirmed.");
      // The receipt carries the original fresh IDs even when Check returns a newer Draft.
      expectedDigest = await digest(JSON.stringify(copiedDemoScreen(frozen.source, operation.screenId, source.guideIds)));
    } else if (cardInput) {
      const source = operation.cardSource;
      if (!source || Object.keys(source).length !== 2 ||
          !Object.hasOwn(source, "cardKind") || !Object.hasOwn(source, "actionId") ||
          source.cardKind !== cardInput.cardKind ||
          !attempt.cardOccupiedIds || [operation.screenId, source.actionId].some(id => attempt.cardOccupiedIds!.includes(id)))
        throw new Error("The immutable initial card identity could not be confirmed.");
      expectedDigest = await digest(JSON.stringify(initialDemoCard(operation.screenId, source.actionId, cardInput)));
    } else {
      if (attempt.expectedDigest !== null) expectedDigest = attempt.expectedDigest;
      else {
        if (!proposal.screen || "cardKind" in proposal.screen || !attempt.dimensions)
          throw new Error("The immutable initial screenshot could not be confirmed.");
        expectedDigest = await digest(canonicalInitialDemoScreen(operation.screenId, proposal.screen, attempt.dimensions.width, attempt.dimensions.height));
      }
    }
    if (!this.active || this.attempt !== attempt) return;
    if (
      operation.screenDigest !== expectedDigest ||
      (value.content.generation === this.generation &&
        value.content.revision < operation.revision)
    )
      throw new Error("The immutable initial Screen could not be confirmed.");
    const bytes = Uint8Array.from(atob(value.stateBase64), (char) =>
      char.charCodeAt(0),
    );
    if (cardInput && value.content.generation === this.generation && value.content.revision > operation.revision) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const current = demoScreenRecords(scratch).find(record => record.id === operation.screenId);
        // Later author edits may change content, but a retained card cannot become a screenshot or replace its owned action.
        if (current && (!current.managed || !("cardKind" in current.screen) ||
            current.screen.cardKind !== operation.cardSource!.cardKind ||
            current.screen.overlays[0].id !== operation.cardSource!.actionId))
          throw new Error("The recovered card identity could not be confirmed.");
      } finally { scratch.destroy(); }
    }
    if (
      value.content.generation === this.generation &&
      value.content.revision === operation.revision
    ) {
      const scratch = new Y.Doc();
      try {
        Y.applyUpdate(scratch, bytes);
        const record = demoScreenRecords(scratch).find(
          (record) => record.id === operation.screenId,
        );
        if (
          !record ||
          !record.managed ||
          record.deleted !== (proposal.action === "remove" || proposal.action === "delete")
        )
          throw new Error("The saved Screen lifecycle could not be confirmed.");
        if (proposal.action === "duplicate") {
          const guides = scratch.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>;
          const copiedIds = operation.duplicateSource!.guideIds;
          const owned = [...guides].filter(([, guide]) => guide.get("screenId") === operation.screenId);
          // Equal canonical content alone cannot prove the new retained native lifecycle.
          if (owned.length !== copiedIds.length || copiedIds.some(id => {
            const guide = guides.get(id);
            const overlay=record.screen.overlays.find(overlay=>overlay.id===id);
            return !guide || guide.get("screenId") !== operation.screenId || guide.get("deleted") !== false ||
              !overlay || !copiedOverlayContainers(guide,overlay);
          })) throw new Error("The copied Guide ownership could not be confirmed.");
        }
        if (cardInput) {
          const guides = scratch.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>;
          const source = operation.cardSource!;
          const owned = [...guides].filter(([, guide]) => guide.get("screenId") === operation.screenId);
          if (!("cardKind" in record.screen) || record.screen.cardKind !== source.cardKind ||
              record.screen.overlays[0].id !== source.actionId || owned.length !== 1 ||
              owned[0]![0] !== source.actionId || owned[0]![1].get("deleted") !== false)
            throw new Error("The saved card action ownership could not be confirmed.");
        }
        if (!record.deleted) {
          const actualDraft = decodeDraft(bytes);
          if (
            actualDraft.kind !== "demo" ||
            !samePlacement(
              demoScreenPlacement(actualDraft, operation.screenId),
              operation.placement,
            )
          )
            throw new Error(
              "The saved Screen position could not be confirmed.",
            );
        }
        // Every lifecycle result retains its immutable source payload, including hidden Screens.
        let initialPayload: DemoScreen | null = null;
        if (proposal.action === "create") {
          if (cardInput) initialPayload = initialDemoCard(operation.screenId, operation.cardSource!.actionId, cardInput);
          else {
            if (!proposal.screen || "cardKind" in proposal.screen || !attempt.dimensions)
              throw new Error("The saved initial screenshot could not be confirmed.");
            initialPayload = initialDemoScreen(operation.screenId, proposal.screen, attempt.dimensions.width, attempt.dimensions.height);
          }
        }
        if ((await digest(JSON.stringify(record.screen))) !== expectedDigest ||
            (initialPayload !== null && JSON.stringify(record.screen) !== JSON.stringify(initialPayload)))
          throw new Error("The saved initial Screen could not be confirmed.");
      } finally {
        scratch.destroy();
      }
    }
    if (!this.active || this.attempt !== attempt) return;
    if (value.content.generation !== this.generation) {
      // Never resolve an old change into the facade: authority is asynchronous,
      // so the old room may still look live while that read is in flight.
      this.olderGeneration();
      try {
        await this.authority();
      } catch {
        /* The immutable receipt still confirms the earlier outcome. */
      }
      if (!this.active || this.attempt !== attempt) return;
      this.attempt = null;
      this.view = {
        ...initial,
        error:
          "This Screen change was confirmed in an earlier Draft. Reopen the current Draft.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    if (!this.roomCurrent()) {
      this.attempt = null;
      this.view = {
        ...initial,
        error:
          "This Screen change was confirmed, but the Draft room is no longer current. Reopen the current Draft.",
      };
      attempt.reject(new Error(this.view.error));
      this.publish();
      return;
    }
    Y.applyUpdate(this.doc, bytes, this.provider);
    this.attempt = null;
    this.view = { ...initial };
    attempt.resolve(operation);
    this.publish();
  }
  private async failure(
    reason: unknown,
    attempt: NonNullable<DraftDemoScreenController["attempt"]>,
    checking: boolean,
  ) {
    if (!this.active || this.attempt !== attempt) return;
    if (reason instanceof ApiError && reason.status === 401) {
      this.attempt = null;
      this.view = { ...initial };
      attempt.reject(reason);
      this.denied();
      return;
    }
    const uncertain =
      checking ||
      !(reason instanceof ApiError) ||
      !reason.status ||
      reason.status >= 500;
    if (!uncertain) {
      this.attempt = null;
      attempt.reject(reason);
    }
    this.view = {
      pending: false,
      unknown: uncertain,
      conflict:
        !uncertain && reason instanceof ApiError && reason.status === 409,
      error:
        reason instanceof Error
          ? reason.message
          : "The Screen change outcome is unconfirmed. Check its status.",
    };
    this.publish();
    if (
      reason instanceof ApiError &&
      [403, 404, 409, 410].includes(reason.status)
    ) {
      try {
        await this.authority();
      } catch {
        /* Preserve the proposal and the original failure. */
      }
    }
  }
  private async send(
    attempt: NonNullable<DraftDemoScreenController["attempt"]>,
  ) {
    try {
      const value = await this.request<DemoScreenStatus>(
        this.path(attempt.id),
        attempt.proposal,
      );
      await this.accept(value, attempt);
    } catch (reason) {
      await this.failure(reason, attempt, false);
    }
  }
  private async submit(
    build: (current: ContentReceipt) => DemoScreenProposal,
    expectedDigest: string | null,
    dimensions: { width: number; height: number } | null = null,
    reviewedSnapshot: string | null = null,
    duplicate: { source: DemoScreen; occupiedIds: string[] } | null = null,
    cardOccupiedIds: string[] | null = null,
  ) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Screen change first.");
    const sequence = ++this.sequence;
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(
        `/api/contents/${this.contentId}`,
      );
      if (!this.active || sequence !== this.sequence)
        throw new Error("The Draft room closed.");
      if (
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1 ||
        !Number.isSafeInteger(current.content.generation) ||
        current.content.generation < 1
      )
        throw new Error("The current Draft revision could not be confirmed.");
      if (
        current.content.id !== this.contentId ||
        current.content.kind !== "demo" ||
        current.content.generation !== this.generation
      ) {
        if (current.content.generation !== this.generation)
          this.olderGeneration();
        await this.authority();
        throw new Error(
          "The Draft changed. Reopen its current generation before changing a Screen.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const proposal = build(current);
      canonicalDemoScreenProposal({ contentId: this.contentId, ...proposal });
      const immutableDigest = reviewedSnapshot === null
        ? expectedDigest : await digest(reviewedSnapshot);
      if (!this.active || sequence !== this.sequence || !this.allowed())
        throw new Error("The Draft room changed.");
      return await new Promise<DemoScreenOperation>((resolve, reject) => {
        this.attempt = {
          id: crypto.randomUUID(),
          projectId: current.content.projectId,
          proposal: structuredClone(proposal),
          expectedDigest: immutableDigest,
          dimensions,
          duplicate,
          cardOccupiedIds,
          resolve,
          reject,
        };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !this.attempt) {
        this.view.pending = false;
        this.view.error =
          reason instanceof Error
            ? reason.message
            : "The Screen change failed.";
        this.publish();
      }
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (
        reason instanceof ApiError &&
        [403, 404, 409, 410].includes(reason.status)
      ) {
        try {
          await this.authority();
        } catch {
          /* Keep the original failure. */
        }
      }
      throw reason;
    }
  }
  create(
    input: DemoScreenInput,
    placement: DemoScreenPlacement,
    expectedRevision: number,
    dimensions: { width: number; height: number },
  ) {
    const frozenDimensions = { ...dimensions };
    const normalized = initialDemoScreen(
      this.contentId,
      structuredClone(input),
      frozenDimensions.width,
      frozenDimensions.height,
    );
    const frozenInput = {
      assetId: normalized.assetId,
      title: normalized.title,
      altText: normalized.altText,
    };
    const frozenPlacement = validateDemoScreenPlacement(
      structuredClone(placement),
    );
    return this.submit(
      () => ({
        generation: this.generation,
        action: "create",
        screenId: null,
        screen: {
          assetId: frozenInput.assetId,
          title: frozenInput.title.trim(),
          altText: frozenInput.altText.trim(),
        },
        placement: frozenPlacement,
        expectedRevision,
        sourceOperationId: null,
        expectedOperationId: null,
      }),
      null,
      frozenDimensions,
    );
  }
  createCard(input: DemoCardInput, placement: DemoScreenPlacement, expectedRevision: number) {
    // Validate and copy literal card/body/action before a native flush can yield.
    const frozenInput = validateDemoCardInput(input);
    const frozenPlacement = validateDemoScreenPlacement(structuredClone(placement));
    const root = this.doc.getMap("draft");
    const occupiedIds = ["screens", "chapters", "overlays"].flatMap(key => [...(root.get(key) as Y.Map<unknown>).keys()]);
    return this.submit(current => {
      if (current.draft.kind !== "demo" || current.content.revision !== expectedRevision)
        throw new Error("The Draft changed. Review the current card position.");
      const chapter = current.draft.chapters.find(chapter => chapter.id === frozenPlacement.chapterId);
      const ids = chapter?.screens.map(screen => screen.id);
      const at = frozenPlacement.nextScreenId === null ? ids?.length : ids?.indexOf(frozenPlacement.nextScreenId);
      if (!ids || at === undefined || at < 0 ||
          (ids[at - 1] ?? null) !== frozenPlacement.previousScreenId ||
          (ids[at] ?? null) !== frozenPlacement.nextScreenId)
        throw new Error("The card position changed. Review its current adjacent position.");
      return { generation: this.generation, action: "create", screenId: null,
        screen: frozenInput, placement: frozenPlacement, expectedRevision,
        sourceOperationId: null, expectedOperationId: null };
    }, null, null, null, null, occupiedIds);
  }
  duplicate(
    screenId: string,
    placement: DemoScreenPlacement,
    expectedRevision: number,
    reviewedScreen: DemoScreen,
  ) {
    const source = structuredClone(reviewedScreen), snapshot = JSON.stringify(source);
    if (source.id !== screenId) throw new Error("Review the exact Screen before duplicating it.");
    const frozenPlacement = validateDemoScreenPlacement(structuredClone(placement));
    const root = this.doc.getMap("draft");
    const occupiedIds = ["screens", "chapters", "overlays"].flatMap(key =>
      [...(root.get(key) as Y.Map<unknown>).keys()]);
    return this.submit(current => {
      const actual = current.draft.kind === "demo" ? current.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId) : null;
      if (current.content.revision !== expectedRevision || JSON.stringify(actual) !== snapshot)
        throw new Error("The source Screen changed. Review its current copy and position.");
      return {
        generation: this.generation, action: "duplicate", screenId, screen: null,
        placement: frozenPlacement, expectedRevision, sourceOperationId: null, expectedOperationId: null,
      };
    }, null, null, snapshot, { source, occupiedIds });
  }
  delete(
    screenId: string,
    placement: DemoScreenPlacement,
    expectedRevision: number,
    reviewedScreen: DemoScreen,
  ) {
    // Preserve exact native whitespace, Guides and optional fields before flushing.
    const snapshot = structuredClone(reviewedScreen);
    if (snapshot.id !== screenId)
      throw new Error("Review the exact Screen before deleting it.");
    const frozenPlacement = validateDemoScreenPlacement(structuredClone(placement));
    return this.submit(() => ({
      generation: this.generation, action: "delete", screenId, screen: null,
      placement: frozenPlacement, expectedRevision,
      sourceOperationId: null, expectedOperationId: null,
    }), null, null, JSON.stringify(snapshot));
  }
  /** Review a visible full Screen only after native edits have persisted. */
  async reviewDeletion(screenId: string) {
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Screen change first.");
    const sequence = ++this.sequence;
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(`/api/contents/${this.contentId}`);
      if (!this.active || sequence !== this.sequence)
        throw new Error("The Draft room closed.");
      if (current.content.id !== this.contentId || current.content.kind !== "demo" ||
          current.draft.kind !== "demo" || current.content.generation !== this.generation) {
        if (current.content.generation !== this.generation) this.olderGeneration();
        await this.authority();
        throw new Error("Reopen the current Draft before reviewing Screen deletion.");
      }
      if (!this.allowed() || !Number.isSafeInteger(current.content.revision) || current.content.revision < 1)
        throw new Error("The current Draft needs fresh confirmation.");
      const screen = current.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId);
      if (!screen) throw new Error("The Screen is unavailable. Review the current Draft.");
      return {
        draft: structuredClone(current.draft), screen: structuredClone(screen),
        placement: demoScreenPlacement(current.draft, screenId), revision: current.content.revision,
      };
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (reason instanceof ApiError && [403, 404, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Preserve the original read failure. */ }
      }
      throw reason;
    } finally {
      if (this.active && sequence === this.sequence) {
        this.view.pending = false; this.publish();
      }
    }
  }
  /** Review only an explicit adjacent gap after native persistence. */
  async review(placement: DemoScreenPlacement) {
    const frozenPlacement = validateDemoScreenPlacement(
      structuredClone(placement),
    );
    if (!this.active || this.attempt || this.view.pending)
      throw new Error("Resolve the current Screen change first.");
    const sequence = ++this.sequence;
    this.view = { ...initial, pending: true };
    this.publish();
    try {
      await this.flush();
      const current = await this.request<ContentReceipt>(
        `/api/contents/${this.contentId}`,
      );
      if (!this.active || sequence !== this.sequence)
        throw new Error("The Draft room closed.");
      if (
        !Number.isSafeInteger(current.content.revision) ||
        current.content.revision < 1 ||
        !Number.isSafeInteger(current.content.generation) ||
        current.content.generation < 1
      )
        throw new Error("The current Draft revision could not be confirmed.");
      if (
        current.content.id !== this.contentId ||
        current.content.kind !== "demo" ||
        current.draft.kind !== "demo" ||
        current.content.generation !== this.generation
      ) {
        if (current.content.generation !== this.generation)
          this.olderGeneration();
        await this.authority();
        throw new Error(
          "Reopen the current Draft before reviewing Screen insertion.",
        );
      }
      if (!this.allowed())
        throw new Error("The current Draft needs fresh confirmation.");
      const chapter = current.draft.chapters.find(
        (chapter) => chapter.id === frozenPlacement.chapterId,
      );
      const ids = chapter?.screens.map((screen) => screen.id);
      const index =
        frozenPlacement.nextScreenId === null
          ? ids?.length
          : ids?.indexOf(frozenPlacement.nextScreenId);
      if (
        !ids ||
        index === undefined ||
        index < 0 ||
        (ids[index - 1] ?? null) !== frozenPlacement.previousScreenId ||
        (ids[index] ?? null) !== frozenPlacement.nextScreenId
      )
        throw new Error(
          "The Screen position changed. Choose its current adjacent position.",
        );
      return {
        draft: structuredClone(current.draft),
        revision: current.content.revision,
        placement: frozenPlacement,
      };
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) this.denied();
      else if (
        reason instanceof ApiError &&
        [403, 404, 410].includes(reason.status)
      ) {
        try {
          await this.authority();
        } catch {
          /* Keep the original read failure. */
        }
      }
      throw reason;
    } finally {
      if (this.active && sequence === this.sequence) {
        this.view.pending = false;
        this.publish();
      }
    }
  }
  inverse(
    entry: DemoScreenHistory,
    direction: "undo" | "redo",
    latest: string,
  ) {
    const frozen = structuredClone(entry);
    return this.submit(
      () => ({
        generation: this.generation,
        action: (direction === "undo") !== (frozen.action === "delete") ? "remove" : "restore",
        screenId: frozen.screenId,
        screen: null,
        placement: frozen.placement,
        expectedRevision: null,
        sourceOperationId: frozen.sourceOperationId,
        expectedOperationId: latest,
      }),
      frozen.screenDigest,
    );
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true;
    this.publish();
    try {
      const value = await this.request<DemoScreenStatus>(
        `${this.path(attempt.id)}?generation=${this.generation}`,
      );
      await this.accept(value, attempt);
    } catch (reason) {
      await this.failure(reason, attempt, true);
    } finally {
      if (this.active && this.attempt === attempt) {
        this.view.pending = false;
        this.publish();
      }
    }
  }
  dismissError() {
    if (!this.attempt && !this.view.pending) {
      this.view = { ...initial };
      this.publish();
    }
  }
  destroy() {
    this.active = false;
    this.sequence++;
    this.attempt?.reject(new Error("The Draft room closed."));
    this.attempt = null;
    this.view = { ...initial };
  }
}
