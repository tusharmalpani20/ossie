import {
  validateLinkCreateProposal, validateLinkRevokeProposal,
  canonicalLinkCreateProposal, canonicalLinkRevokeProposal,
  validateLink, validateLinkOperation, validateLinkStatus,
  type LinkCreateProposal, type LinkRevokeProposal, type LinkPath,
  type Link, type LinkOperation, type LinkStatus,
} from "./link-operations";

export type DocumentLinkCreateProposal = LinkCreateProposal;
export type DocumentLinkRevokeProposal = LinkRevokeProposal;
export type DocumentLinkPath = LinkPath;
export type DocumentLink = Link<"document">;
export type DocumentLinkOperation = LinkOperation<"document">;
export type DocumentLinkStatus = LinkStatus<"document">;

export const validateDocumentLinkCreateProposal = validateLinkCreateProposal;
export const validateDocumentLinkRevokeProposal = validateLinkRevokeProposal;
export const canonicalDocumentLinkCreateProposal = canonicalLinkCreateProposal;
export const canonicalDocumentLinkRevokeProposal = canonicalLinkRevokeProposal;

/** The expected content kind is fixed by the caller's contract, never inferred. */
export function validateDocumentLink(value: unknown): DocumentLink {
  return validateLink(value, "document");
}
export function validateDocumentLinkOperation(value: unknown): DocumentLinkOperation {
  return validateLinkOperation(value, "document");
}
export function validateDocumentLinkStatus(value: unknown): DocumentLinkStatus {
  return validateLinkStatus(value, "document");
}
