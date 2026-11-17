import { DEMO_HISTORY_EDIT_FIELDS, DEMO_HISTORY_OPERATIONS, DEMO_HISTORY_RESTORE_SUMMARY, MCP_HISTORY_CREATION_SUMMARY } from "@ossie/shared";

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;
const operationCase = (field: "type" | "label", fallback: string) => `CASE a.operation ${DEMO_HISTORY_OPERATIONS.map(item => `WHEN ${literal(item.operation)} THEN ${literal(item[field])}`).join(" ")} ELSE ${literal(fallback)} END`;
export const demoHistoryTypeSql = operationCase("type", "other");
export const demoHistoryLabelSql = operationCase("label", "Saved Demo change");
const parts = DEMO_HISTORY_EDIT_FIELDS.map(field => {
  const value = `a.summary->'changes'->${literal(field.key)}`;
  if (field.kind === "boolean") return `CASE WHEN ${value}='true'::jsonb THEN ${literal(field.singular)} END`;
  const count = `CASE WHEN jsonb_typeof(${value})='number' AND (${value})::text ~ '^[0-9]+$' THEN (${value})::text::numeric ELSE 0 END`;
  return `CASE WHEN (${count})=1 THEN ${literal(field.singular)} WHEN (${count})>1 AND (${count})<=9007199254740991 THEN (${count})::text || ' ' || ${literal(field.plural)} END`;
});
const edits = `concat_ws('; ',${parts.join(",")})`;
const sourceRevision = `CASE WHEN jsonb_typeof(a.summary->'sourceRevision')='number'
 AND (a.summary->>'sourceRevision') ~ '^[1-9][0-9]*$' THEN (a.summary->>'sourceRevision')::numeric ELSE 0 END`;
// Search only the same positive, readable fields returned to the person. Raw
// Audit JSON (including URLs/private prose) is not an additional search index.
export const demoHistorySummarySql = `CASE
 WHEN a.operation='content.draft.restored' THEN CASE WHEN (${sourceRevision})>0 AND (${sourceRevision})<=9007199254740991
 THEN 'Working Draft restored from saved revision ' || (a.summary->>'sourceRevision') || '.' ELSE ${literal(DEMO_HISTORY_RESTORE_SUMMARY)} END
 WHEN a.operation='content.draft.edited' AND ${edits}<>'' THEN ${edits} || '.'
 WHEN a.operation='content.draft.created' THEN CASE WHEN a.summary->>'source'='capture' THEN 'Created from captured Screens.' WHEN a.summary->>'source'='duplicate' THEN 'Created by duplicating a saved Demo.' WHEN a.summary->>'source'='mcp' THEN ${literal(MCP_HISTORY_CREATION_SUMMARY)} ELSE 'Created a blank Demo.' END
 WHEN ${demoHistoryTypeSql}='other' THEN 'Saved a Demo change.'
 ELSE ${demoHistoryLabelSql} || '.' END`;
