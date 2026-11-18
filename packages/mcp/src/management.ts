import { z } from "zod";
import { connectionPolicy } from "./contracts";

const id = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const operationId = z.uuid();
const label = z.string().trim().min(1).max(120).refine(value => !/[\u0000-\u001f\uD800-\uDFFF]/u.test(value));
const policyVersion = z.number().int().min(1).max(2_147_483_647);
const identity = { connectionId: id, revision: policyVersion };
export const maxApprovedCredentials = 1000;
export const connectionProposal = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), name: label, agentLabel: label, policy: connectionPolicy }),
  z.strictObject({ action: z.literal("rename"), ...identity, name: label }),
  z.strictObject({
    action: z.literal("set-policy"), ...identity, policy: connectionPolicy,
    removedProjectIds: z.array(id).max(1000).refine(ids => ids.length === new Set(ids).size).optional(),
    removeUnavailableProjects: z.literal(true).optional(),
    approvedAuthorizationIds: z.array(id).max(maxApprovedCredentials).refine(ids => ids.length === new Set(ids).size).optional(),
    applyToAllActive: z.literal(true).optional(),
  }).refine(({ applyToAllActive, approvedAuthorizationIds }) => !applyToAllActive || approvedAuthorizationIds === undefined)
    .refine(({ policy: { projects }, removedProjectIds, removeUnavailableProjects }) => projects.mode === "selected"
    ? !removedProjectIds || removedProjectIds.every(id => !projects.projectIds.includes(id))
    : !removedProjectIds && !removeUnavailableProjects),
  z.strictObject({ action: z.literal("revoke"), ...identity }),
  z.strictObject({ action: z.literal("revoke-oauth"), ...identity, authorizationId: id }),
]);
export const connectionCommand = z.strictObject({ operationId, proposal: connectionProposal });
const issuance = { label, days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30), policyVersion };
export const personalTokenProposal = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("issue"), ...issuance }),
  z.strictObject({ action: z.literal("replace"), ...issuance, tokenId: id }),
  z.strictObject({ action: z.literal("revoke"), tokenId: id }),
]);
export const personalTokenCommand = z.strictObject({ operationId, proposal: personalTokenProposal });
export type ConnectionProposal = z.infer<typeof connectionProposal>;
export type PersonalTokenProposal = z.infer<typeof personalTokenProposal>;

/** Canonical wire proposal for matching an account-owned receipt across a lost response. */
export const serializeConnectionProposal = (proposal: ConnectionProposal) => JSON.stringify(connectionProposal.parse(proposal));
export const serializePersonalTokenProposal = (connectionId: string, proposal: PersonalTokenProposal) =>
  JSON.stringify({ connectionId, ...personalTokenProposal.parse(proposal) });
