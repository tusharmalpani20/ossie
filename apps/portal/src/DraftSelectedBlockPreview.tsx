import { Button } from "@ossie/ui/components/button";
import { DocumentGif } from "./DocumentGif";
import { DocumentDivider } from "./DocumentDivider";
import { DocumentHeader } from "./DocumentHeader";
import type { Group } from "./draft-editor-fields";

/** Present fixed/bodyless blocks without adding a wrapper around their existing DOM. */
export function DraftSelectedBlockPreview({
  group, projectId, disabled, gifResetKey, onImageFailure,
  onDeleteGif, onDeleteDivider, onDeleteHeader, showActions = true,
}: {
  group: Group | undefined;
  projectId: string;
  disabled: boolean;
  gifResetKey: string;
  onImageFailure: () => void;
  onDeleteGif: () => void;
  onDeleteDivider: () => void;
  onDeleteHeader: () => void;
  showActions?: boolean;
}) {
  return <>
    {showActions && group?.gif && <Button variant="danger" disabled={disabled} onClick={onDeleteGif}>Delete GIF</Button>}
    {group?.gif && <div>
      {showActions && <h2 id={`draft-gif-${group.id}-heading`} tabIndex={-1}>GIF block</h2>}
      <DocumentGif projectId={projectId} gif={group.gif}
        resetKey={gifResetKey} onImageFailure={onImageFailure} />
    </div>}
    {showActions && group?.divider && <Button variant="danger" disabled={disabled} onClick={onDeleteDivider}>Delete Divider</Button>}
    {group?.divider && <div>{showActions && <h2 id={`draft-divider-${group.id}-heading`} tabIndex={-1}>Divider</h2>}<DocumentDivider /></div>}
    {showActions && group?.headerTitle !== undefined && <Button variant="danger" disabled={disabled} onClick={onDeleteHeader}>Delete Header</Button>}
    {group?.headerTitle !== undefined && <div className="document-header-preview">{showActions && <p className="content-meta">Header preview</p>}<DocumentHeader title={group.headerTitle} /></div>}
  </>;
}
