export type DemoPreviewScope = { contentId: string; linkId: string };
const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/** Exact private shell classification grants framing only to the isolated viewer. */
export function parseDemoPreviewPath(pathname: string): DemoPreviewScope | null {
  const match = /^\/_preview\/demos\/([^/]+)\/links\/([^/]+)$/.exec(pathname);
  if (!match || !id.test(match[1]!) || !id.test(match[2]!)) return null;
  return { contentId: match[1]!, linkId: match[2]! };
}
export function demoPreviewPath(scope: DemoPreviewScope): string {
  if (!id.test(scope.contentId) || !id.test(scope.linkId)) throw new Error('This preview scope is invalid.');
  return `/_preview/demos/${scope.contentId}/links/${scope.linkId}`;
}
