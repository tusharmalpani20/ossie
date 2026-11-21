import type { DocumentCrop } from "@ossie/shared";
import { api, ApiError } from "./api";
import { contentUnknown } from "./content-types";

type ProjectMediaRedactionReceipt = {
  operationId: string;
  asset: { id: string; projectId: string; sourceType: "derivative"; sourceAssetId: string } | null;
};

type MediaRedactionView =
  | { phase: "ready" | "pending" | "checking" | "unknown" | "absent" | "removed" | "failed" }
  | { phase: "saved"; assetId: string };

/** An uncertain save retains only enough identity to read its exact result. */
export class ProjectMediaRedactionController {
  view: MediaRedactionView = { phase: "ready" };
  private attempt: { sourceAssetId: string; operationId: string } | null = null;
  private active = true;

  constructor(private projectId: string, private changed: () => void, private request: typeof api = api) {}

  get blocked() {
    return this.view.phase === "pending" || this.view.phase === "unknown" || this.view.phase === "checking";
  }

  private publish(view: MediaRedactionView) {
    if (!this.active) return;
    this.view = view;
    this.changed();
  }

  private path(sourceAssetId: string, operationId: string) {
    return `/api/projects/${encodeURIComponent(this.projectId)}/media/${encodeURIComponent(sourceAssetId)}/redact/${operationId}`;
  }

  private accept(value: ProjectMediaRedactionReceipt, checking: boolean) {
    const attempt = this.attempt;
    if (!attempt || !value || value.operationId !== attempt.operationId) throw Error("Unconfirmed redaction receipt");
    if (checking && value.asset === null) {
      this.attempt = null;
      this.publish({ phase: "absent" });
      return;
    }
    const asset = value.asset;
    if (!asset || asset.projectId !== this.projectId || asset.sourceAssetId !== attempt.sourceAssetId ||
      asset.sourceType !== "derivative" || asset.id === attempt.sourceAssetId || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(asset.id))
      throw Error("Unconfirmed redacted copy");
    this.attempt = null;
    this.publish({ phase: "saved", assetId: asset.id });
  }

  async create(sourceAssetId: string, region: DocumentCrop) {
    if (!this.active || this.blocked || this.view.phase === "saved") return;
    const operationId = crypto.randomUUID();
    this.attempt = { sourceAssetId, operationId };
    this.publish({ phase: "pending" });
    try {
      const value = await this.request<ProjectMediaRedactionReceipt>(this.path(sourceAssetId, operationId), { region });
      if (this.active) this.accept(value, false);
    } catch (failure) {
      if (!this.active) return;
      if (contentUnknown(failure)) this.publish({ phase: "unknown" });
      else {
        this.attempt = null;
        this.publish({ phase: "failed" });
      }
    }
  }

  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.phase !== "unknown") return;
    this.publish({ phase: "checking" });
    try {
      const value = await this.request<ProjectMediaRedactionReceipt>(this.path(attempt.sourceAssetId, attempt.operationId));
      if (this.active) this.accept(value, true);
    } catch (failure) {
      if (!this.active) return;
      if (failure instanceof ApiError && failure.status === 410) {
        this.attempt = null;
        this.publish({ phase: "removed" });
      } else this.publish({ phase: "unknown" });
    }
  }

  destroy() {
    this.active = false;
    this.attempt = null;
  }
}
