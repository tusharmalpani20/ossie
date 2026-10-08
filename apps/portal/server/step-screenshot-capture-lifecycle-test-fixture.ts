import type { SQL } from "bun";

// Committed historical receipt setup for lifecycle tests only. This does not prove
// acquisition, current empty-Step admission, PNG upload or attachment authority.
export async function seedStepScreenshotCaptureReceipt(db: SQL, scope: {
  actorId: string; projectId: string; contentId: string; assetId: string; origin: string;
}) {
  const operationId = crypto.randomUUID();
  const rows = await db`INSERT INTO step_screenshot_capture_operations(actor_id,operation_id,instance_id,origin,
    organization_id,project_id,content_id,generation,step_id,baseline_digest,causal_sequence,proposal_digest,sha256,asset_id,duplicate)
    SELECT ${scope.actorId},${operationId},i.id,${scope.origin},c.organization_id,c.project_id,c.id,c.generation,
      gen_ulid(),${"a".repeat(64)},0,${"b".repeat(64)},a.sha256,a.id,true
    FROM deployment_identity i,contents c JOIN media_assets a ON a.project_id=c.project_id
    WHERE c.id=${scope.contentId} AND c.project_id=${scope.projectId} AND a.id=${scope.assetId}
    RETURNING to_jsonb(step_screenshot_capture_operations) AS row`;
  if (rows.length !== 1) throw new Error("Require exactly one owned Content, asset and deployment identity.");
  return { operationId, row: rows[0].row as Record<string, unknown> };
}
