import { createHmac, timingSafeEqual } from "node:crypto";
import type { TransactionSQL } from "bun";
import type { ToolInput } from "@ossie/mcp/contracts";
import { defaultDocumentLinkAnalyticsDateRange, validateDocumentLinkAnalyticsDateRange, validateProjectAnalyticsQuery } from "@ossie/shared";
import { ApiError } from "../core";
import { readStoredDemoLinkAnalytics } from "../demo-analytics-aggregate";
import { readStoredDocumentLinkAnalytics } from "../document-analytics-aggregate";
import { readStoredProjectAnalytics } from "../project-analytics";
import { effectiveMcpPolicy, mcpProjectAccess, type LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";

const required = ["analytics:read"] as const;
const definitions = {
  views: "Visits opened within the selected UTC date range.",
  started: "Visits that reached a tracked Step or Screen.",
  completed: "Visits that recorded completion in Ossie.",
  completionRate: "Completed visits divided by started visits.",
  reached: "Visits that reached this position or a later tracked position.",
};

function signature(secret: string, scope: string, page: number) {
  return createHmac("sha256", secret).update(JSON.stringify([scope, page])).digest();
}

function pageFromCursor(cursor: string, secret: string, scope: string) {
  const match = /^([1-9][0-9]{0,5})\.([A-Za-z0-9_-]{43})$/.exec(cursor);
  const invalid = () => new ApiError(422, "This analytics continuation is unavailable.");
  if (!match) throw invalid();
  const page = Number(match[1]);
  const supplied = Buffer.from(match[2], "base64url");
  const expected = signature(secret, scope, page);
  if (supplied.byteLength !== expected.byteLength || !timingSafeEqual(supplied, expected)) throw invalid();
  return page;
}

export async function mcpAnalytics(
  tx: TransactionSQL, authority: LockedMcpAuthority, input: ToolInput<"get_analytics">, secret: string,
) {
  const policy = effectiveMcpPolicy(authority);
  const target = input.target;
  const unavailable = () => new ApiError(404, "This analytics report is unavailable.");
  if (!policy.tools.includes("get_analytics") || !policy.capabilities.includes("analytics:read")) throw unavailable();
  const defaults = defaultDocumentLinkAnalyticsDateRange();
  const range = validateDocumentLinkAnalyticsDateRange({ from: input.from ?? defaults.from, to: input.to ?? defaults.to });
  if (!range) throw new ApiError(422, "Choose a valid UTC analytics date range.");
  const pageSize = input.limit ?? 25;
  const scope = JSON.stringify([authority.userId, authority.connectionId, authority.lineage.authorizationId, policy, target, range, pageSize]);
  const page = input.cursor ? pageFromCursor(input.cursor, secret, scope) : 1;
  const nextCursor = (total: number) => page * pageSize < total
    ? `${page + 1}.${signature(secret, scope, page + 1).toString("base64url")}` : null;
  const frame = {
    target, range, pageSize, definitions, previousDays: (Date.parse(range.to) - Date.parse(range.from)) / 86400000 + 1,
  };

  let contentId = target.kind === "content" ? target.content_id : undefined;
  if (target.kind === "link") {
    const id = target.link_id;
    const targets = await tx`WITH links AS (
      SELECT 'document'::text kind,content_id,project_id FROM document_links WHERE id=${id}
      UNION ALL SELECT 'demo'::text kind,content_id,project_id FROM demo_links WHERE id=${id}
    ) SELECT l.kind,l.content_id::text,l.project_id::text FROM links l
      JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
      WHERE c.organization_id=${policy.organizationId} AND c.deleted_at IS NULL AND c.kind=l.kind`;
    if (targets.length !== 1) throw unavailable();
    contentId = targets[0].content_id as string;
  }
  const content = contentId ? await lockMcpContent(tx, authority, "get_analytics", contentId, required) : null;
  if (target.kind === "link") {
    if (!content) throw unavailable();
    const read = content.kind === "document" ? readStoredDocumentLinkAnalytics : readStoredDemoLinkAnalytics;
    const result = await read(tx, content, target.link_id, range);
    const progress = "steps" in result ? result.steps : result.screens;
    return {
      ...frame, projectId: content.projectId, contentId: content.id, publicationId: result.link.publicationId,
      contentKind: content.kind, views: result.views, started: result.started, completed: result.completed,
      completionRate: result.completionRate, previousViews: result.previousViews, dailyViews: result.dailyViews,
      progress: progress.slice((page - 1) * pageSize, page * pageSize), nextCursor: nextCursor(progress.length),
    };
  }
  const projectId = content?.projectId ?? (target.kind === "project" ? target.project_id : null);
  if (!projectId) throw unavailable();
  if (!content) await mcpProjectAccess(tx, authority, "get_analytics", projectId, required);
  const query = validateProjectAnalyticsQuery({ ...range, page, pageSize, kind: content?.kind ?? "all", status: "all" });
  if (!query) throw new ApiError(422, "This analytics page is unavailable.");
  const result = await readStoredProjectAnalytics(tx, projectId, query, content?.id);
  return {
    ...frame, projectId, totalLinks: result.totalLinks, activeLinks: result.activeLinks, linkedContents: result.linkedContents,
    views: result.views, started: result.started, completed: result.completed, completionRate: result.completionRate,
    previousViews: result.previousViews, dailyViews: result.dailyViews,
    links: result.links.map(({ link, views, started, completed, completionRate }) => ({
      linkId: link.id, publicationId: link.publicationId, contentId: link.contentId,
      contentKind: link.kind, views, started, completed, completionRate,
    })),
    nextCursor: nextCursor(result.totalLinks),
  };
}
