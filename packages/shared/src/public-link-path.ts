import type { DocumentLinkPath } from './document-link-operations';

const readableSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function validSlug(value: string): boolean {
  return value.length >= 2 && value.length <= 63 && readableSlug.test(value);
}

/** Exact shell classification is shared by routing and the public framing boundary. */
export function parsePublicLinkPath(pathname: string): DocumentLinkPath | null {
  const match = /^\/([^/]+)\/([^/]+)\/share\/([^/]+)$/.exec(pathname);
  if (!match || !match.slice(1).every(value => validSlug(value!))) return null;
  return { organizationSlug: match[1]!, projectSlug: match[2]!, linkSlug: match[3]! };
}

/** Use the Link's stored path, rather than deriving it from current parent identities. */
export function publicLinkPath(path: DocumentLinkPath): string {
  if (![path.organizationSlug, path.projectSlug, path.linkSlug].every(validSlug))
    throw new Error('This public Link path is invalid.');
  return `/${path.organizationSlug}/${path.projectSlug}/share/${path.linkSlug}`;
}
