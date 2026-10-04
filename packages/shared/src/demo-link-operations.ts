import {
  validateLinkCreateProposal, validateLinkRevokeProposal,
  canonicalLinkCreateProposal, canonicalLinkRevokeProposal,
  validateLink, validateLinkOperation, validateLinkStatus,
  type LinkCreateProposal, type LinkRevokeProposal, type LinkPath,
  type Link, type LinkOperation, type LinkStatus,
} from "./link-operations";

export type DemoLinkCreateProposal = LinkCreateProposal;
export type DemoLinkRevokeProposal = LinkRevokeProposal;
export type DemoLinkPath = LinkPath;
export type DemoLink = Link<"demo">;
export type DemoLinkOperation = LinkOperation<"demo">;
export type DemoLinkStatus = LinkStatus<"demo">;

export const validateDemoLinkCreateProposal = validateLinkCreateProposal;
export const validateDemoLinkRevokeProposal = validateLinkRevokeProposal;
export const canonicalDemoLinkCreateProposal = canonicalLinkCreateProposal;
export const canonicalDemoLinkRevokeProposal = canonicalLinkRevokeProposal;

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
