import { draftId, draftString } from './draft-validation';
import { validateProjectDocumentAnalytics, type ProjectDocumentAnalytics } from './project-document-analytics';

export type DocumentAnalyticsContent = { id: string; projectId: string; kind: 'document'; title: string };
export type DocumentAnalyticsSummary = ProjectDocumentAnalytics & { content: DocumentAnalyticsContent };

/** A Document total never accepts another Document's Link or current title. */
export function validateDocumentAnalyticsSummary(value: unknown): DocumentAnalyticsSummary | null {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.getPrototypeOf(value)!==Object.prototype) return null;
  const {content,...metrics}=value as Record<string,unknown>;
  const result=validateProjectDocumentAnalytics(metrics);
  if (!result || !content || typeof content!=='object' || Array.isArray(content) || Object.getPrototypeOf(content)!==Object.prototype) return null;
  const object=content as Record<string,unknown>;
  if (Object.keys(object).length!==4 || Object.keys(object).some(key=>!['id','projectId','kind','title'].includes(key)) || object.kind!=='document') return null;
  try {
    const id=draftId(object.id), projectId=draftId(object.projectId), title=draftString(object.title,1,255);
    if (!title.trim() || projectId!==result.projectId || result.linkedDocuments!==(result.totalLinks?1:0)
      || result.links.some(row=>row.link.contentId!==id || row.documentTitle!==title)) return null;
    return {...result,content:{id,projectId,kind:'document',title}};
  } catch { return null; }
}
