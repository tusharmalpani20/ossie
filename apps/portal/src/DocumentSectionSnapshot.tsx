import type { DocumentSection } from "@ossie/shared";
import { DocumentStepSnapshot } from "./DocumentStepSnapshot";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import { DocumentCallout } from "./DocumentCallout";
import { DocumentHeader } from "./DocumentHeader";
import { DocumentDivider } from "./DocumentDivider";
import { DocumentGif } from "./DocumentGif";
import { documentBlockName } from "./document-block-name";

/** Every ordered contained block stays available in the frozen, read-only review. */
export function DocumentSectionSnapshot({ section, projectId, label }: { section: DocumentSection; projectId: string; label: string }) {
  return <section className="document-section-delete-preview" aria-label={label}>
    <h3>{section.title} <span className="content-meta">· {section.blocks.length} {section.blocks.length === 1 ? "block" : "blocks"}</span></h3>
    {!section.blocks.length ? <p className="content-meta">Empty Section · No contained blocks</p> : <div className="document-section-delete-contents" role="region" aria-label={`${label} ordered contents`} tabIndex={0}>
      <ol>{section.blocks.map(block => <li key={block.id}>
        <p className="document-section-delete-block-name"><strong>{block.type === "step" ? "Step" : documentBlockName(block)}</strong></p>
        {block.type === "step" ? <DocumentStepSnapshot step={block} projectId={projectId} />
          : block.type === "gif" ? <DocumentGif projectId={projectId} gif={block} previewOnly resetKey={JSON.stringify(block)} />
          : block.type === "header" ? <DocumentHeader title={block.title} />
          : block.type === "divider" ? <DocumentDivider />
          : <DocumentCallout type={block.type === "tip" || block.type === "alert" ? block.type : undefined}>
            {block.body.content.every(node => node.type === "paragraph" && node.content.length === 0)
              ? <p className="content-meta">Empty body</p> : <DocumentBodyRenderer body={block.body} />}
          </DocumentCallout>}
      </li>)}</ol>
    </div>}
  </section>;
}
