import {
  validateLinkCreateProposal, validateLinkRevokeProposal, validateLinkRenameProposal,
  canonicalLinkCreateProposal, canonicalLinkRevokeProposal, canonicalLinkRenameProposal,
  validateLink, validateLinkOperation, validateLinkStatus,
  type LinkCreateProposal, type LinkRevokeProposal, type LinkRenameProposal, type LinkPath,
  type Link, type LinkOperation, type LinkStatus,
} from "./link-operations";

export type DemoLinkCreateProposal = LinkCreateProposal;
export type DemoLinkRevokeProposal = LinkRevokeProposal;
export type DemoLinkRenameProposal = LinkRenameProposal;
export type DemoLinkPath = LinkPath;
export type DemoLink = Link<"demo">;
export type DemoLinkOperation = LinkOperation<"demo">;
export type DemoLinkStatus = LinkStatus<"demo">;

export const validateDemoLinkCreateProposal = validateLinkCreateProposal;
export const validateDemoLinkRevokeProposal = validateLinkRevokeProposal;
export const validateDemoLinkRenameProposal = validateLinkRenameProposal;
export const canonicalDemoLinkCreateProposal = canonicalLinkCreateProposal;
export const canonicalDemoLinkRevokeProposal = canonicalLinkRevokeProposal;
export const canonicalDemoLinkRenameProposal = canonicalLinkRenameProposal;

/** The expected content kind is fixed by the caller's contract, never inferred. */
export function validateDemoLink(value: unknown): DemoLink {
  return validateLink(value, "demo");
}
export function validateDemoLinkOperation(value: unknown): DemoLinkOperation {
  return validateLinkOperation(value, "demo");
}
export function validateDemoLinkStatus(value: unknown): DemoLinkStatus {
  return validateLinkStatus(value, "demo");
}
