import { useState } from "react";
import type { DocumentStep } from "@ossie/shared";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";

/** Read-only full Step review, shared by Step and containing Section deletion. */
export function DocumentStepSnapshot({ step, projectId }: { step: DocumentStep; projectId: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  const empty = step.body.content.every(node => node.type === "paragraph" && node.content.length === 0);
  return <div className="document-step-delete-preview">
    <h3>{step.title}</h3>
    {empty ? <p className="content-meta">Empty body</p> : <DocumentBodyRenderer body={step.body} />}
    {step.assetId === null ? <p className="content-meta">No screenshot</p> : <>
      {!imageFailed ? <DocumentAnnotatedImage
        src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(step.assetId)}/original`}
        altText={step.altText} decorative={step.decorative} annotations={step.annotations} crop={step.crop}
        onError={() => setImageFailed(true)} />
        : <p className="content-meta">Screenshot preview unavailable. The reviewed Step remains deletable; Undo needs its retained image.</p>}
      <p className="content-meta"><strong>{step.decorative ? "Decorative image" : "Informative image"}</strong>{!step.decorative && <>: {step.altText}</>}</p>
      {step.crop && <p className="content-meta">Saved Crop</p>}
    </>}
    {step.sourceUrl && <p className="content-meta">Source: <a href={step.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">{step.sourceUrl}</a></p>}
  </div>;
}

