import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon } from "@ossie/ui/components/ossie-action-icons";
import "./document-option-dialog.css";
import { DocumentDivider } from "./DocumentDivider";
import { DocumentGif } from "./DocumentGif";
import { DocumentHeader } from "./DocumentHeader";
import { DocumentCallout } from "./DocumentCallout";
import { documentBlockName } from "./document-block-name";
import { useEffect, useRef, useState } from "react";
import type {
  DocumentBlock,
  DocumentDraft,
  DocumentSection,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";

type Item = {
  id: string;
  section: DocumentSection;
  block: DocumentBlock | null;
  stepNumber: number | null;
};
export function DocumentHistoryPreview({
  draft,
  projectId,
  onImageFailure,
  onLibrary,
}: {
  draft: DocumentDraft;
  projectId: string;
  onImageFailure: () => void;
  onLibrary: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null),
    [outlineOpen, setOutlineOpen] = useState(false),
    [imageFailed, setImageFailed] = useState(false),
    [retry, setRetry] = useState(0);
  let stepNumber = 0;
  const items: Item[] = draft.sections.flatMap((section) => [
    { id: section.id, section, block: null, stepNumber: null },
    ...section.blocks.map((block) => ({
      id: block.id,
      section,
      block,
      stepNumber: block.type === "step" ? ++stepNumber : null,
    })),
  ]);
  const active =
    items.find((item) => item.id === selected) ??
    items.find((item) => item.block) ??
    items[0];
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setImageFailed(false);
    setRetry(0);
  }, [active?.id]);
  const name = (item: Item) =>
    item.block?.type === "step"
      ? `Step ${item.stepNumber}: ${item.block.title}`
      : item.block
        ? `${documentBlockName(item.block)} in ${item.section.title}`
        : item.section.title;
  const choose = (item: Item) => {
    setSelected(item.id);
    setOutlineOpen(false);
  };
  const outline = (
    <VirtualList
      items={items}
      getKey={(item) => item.id}
      resetKey={draft.title}
      label="Historical Draft Contents"
      total={items.length}
      renderItem={(item) => (
        <button
          className="content-outline-item"
          aria-current={item.id === active?.id ? "step" : undefined}
          onClick={() => choose(item)}
        >
          <strong>{name(item)}</strong>
          {item.block && <small>{item.section.title}</small>}
        </button>
      )}
    />
  );
  return (
    <div className="document-history-preview">
      <Button
        className="document-history-outline-open"
        variant="neutral"
        onClick={() => setOutlineOpen(true)}
      >
        Contents · {draft.sections.length} Sections · {stepNumber} Steps
      </Button>
      <div className="content-draft-layout">
        <aside className="workspace-card content-outline document-history-outline">
          <h2>Historical Contents</h2>
          <p>
            {draft.sections.length} Sections · {stepNumber} Steps
          </p>
          {outline}
        </aside>
        <article className="workspace-card content-stage">
          <h2 ref={title} tabIndex={-1}>
            {draft.title}
          </h2>
          <p>{draft.summary}</p>
          <p className="content-meta">Historical Draft · Read-only</p>
          {active && (
            <>
              <h3>{name(active)}</h3>
              {active.block?.type === "gif" ? <DocumentGif projectId={projectId} gif={active.block}
                resetKey={`historical:${active.id}`} onImageFailure={onImageFailure} onLibrary={onLibrary} /> : active.block?.type === "divider" ? <DocumentDivider /> : active.block?.type === "header" ? <DocumentHeader title={active.block.title} /> : active.block ? (
                <DocumentCallout type={active.block.type === "tip" || active.block.type === "alert" ? active.block.type : undefined}>
                  <DocumentBodyRenderer body={active.block.body} />
                </DocumentCallout>
              ) : (
                <p>
                  {active.section.blocks.length
                    ? `${active.section.blocks.length} saved blocks in this Section. Choose one in Contents.`
                    : "This Section was empty at this point."}
                </p>
              )}
              {active.block?.type === "step" && (
                <>
                  {!active.block.assetId ? (
                    <p className="content-note">
                      This Step had no screenshot at this saved point.
                    </p>
                  ) : !imageFailed ? (
                    <DocumentAnnotatedImage
                      readerPresentation
                      contentLanguage={draft.locale}
                      className="content-image"
                      src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(active.block.assetId)}/original?v=${retry}`}
                      altText={active.block.altText}
                      decorative={active.block.decorative}
                      annotations={active.block.annotations}
                      crop={active.block.crop}
                      onError={() => {
                        setImageFailed(true);
                        onImageFailure();
                      }}
                    />
                  ) : (
                    <div className="content-image-error">
                      <h4>Historical image unavailable</h4>
                      <p>
                        The saved screenshot reference and text are retained.
                        Visual placement cannot be checked while this image is
                        unavailable.
                      </p>
                      <div className="document-history-actions">
                        <Button
                          variant="neutral"
                          onClick={() => {
                            setImageFailed(false);
                            setRetry((value) => value + 1);
                          }}
                        >
                          Retry historical image
                        </Button>
                        <Button variant="neutral" onClick={onLibrary}>
                          Open Project Media Library
                        </Button>
                      </div>
                    </div>
                  )}
                  {active.block.sourceUrl && (
                    <p className="content-source">
                      Captured page: {active.block.sourceUrl}
                    </p>
                  )}
                  <p className="content-meta">
                    Saved screenshot description:{" "}
                    {active.block.decorative
                      ? "Decorative image"
                      : active.block.altText || "Empty description"}
                  </p>
                </>
              )}
            </>
          )}
        </article>
      </div>
      <Dialog open={outlineOpen} onOpenChange={setOutlineOpen}>
        <DialogContent className="document-option-dialog">
          <header className="document-option-header"><DialogTitle>Historical Contents</DialogTitle>
          <DialogDescription>
            Choose a saved Section or block to inspect.
          </DialogDescription></header>
          <div className="document-option-body">{outline}</div>
          <footer className="document-option-footer"><IconButton label="Close historical Contents" variant="neutral" onClick={() => setOutlineOpen(false)}><BackActionIcon /></IconButton></footer>
        </DialogContent>
      </Dialog>
    </div>
  );
}
