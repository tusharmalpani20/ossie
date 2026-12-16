import { isProjectRole } from "@ossie/shared";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Images, Upload, ArrowLeft, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import { api, ApiError } from "./api";
import { mediaError, type MediaAsset } from "./media-types";
import type { Project } from "./projects-api";
import { MediaUploads } from "./MediaUploads";
import { ProjectMediaPicker } from "./ProjectMediaPicker";
import "./media.css";
import "./project-image-source-picker.css";

type Metadata = { projectId: string; maxFileBytes: number };
type UploadContext = { epoch: number; maxFileBytes: number; projectName: string | null };

/** Upload saves a Project asset; choosing it for the enclosing review is separate. */
export function ProjectImageSourcePicker({ projectId, currentAssetId, selected, selectionOrder, onChoose, pastedImage, onUploadedImage,
  onFailure, targetName = "Step", disabled, onUploadOpenChange }: {
  projectId: string;
  currentAssetId: string | null;
  selected: MediaAsset | null;
  selectionOrder?: ReadonlyMap<string, number>;
  onChoose: (asset: MediaAsset) => void;
  pastedImage?: File;
  onUploadedImage?: (asset: MediaAsset) => void;
  onFailure: (reason: unknown) => Promise<boolean>;
  targetName?: "Step" | "Screen";
  disabled: boolean;
  onUploadOpenChange: (open: boolean) => void;
}) {
  const [metadata, setMetadata] = useState<Metadata | null>(null);
  const [context, setContext] = useState<UploadContext | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [saved, setSaved] = useState(false);
  const alive = useRef(true), scope = useRef(projectId), epoch = useRef(0), reads = useRef(0);
  const opened = useRef(false), busy = useRef(false), paused = useRef(false);
  const uploadEpoch = useRef(0);
  const limit = useRef<Metadata | null>(null), trigger = useRef<HTMLButtonElement>(null);
  const callbacks = useRef({ onChoose, onFailure, onUploadOpenChange, disabled });
  callbacks.current = { onChoose, onFailure, onUploadOpenChange, disabled };
  scope.current = projectId;
  const current = (generation: number) => alive.current && scope.current === projectId && opened.current && epoch.current === generation;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      epoch.current++;
      reads.current++;
      if (opened.current) {
        opened.current = false;
        callbacks.current.onUploadOpenChange(false);
      }
    };
  }, []);

  function close(generation: number) {
    if (!current(generation) || busy.current) return;
    opened.current = false;
    epoch.current++;
    reads.current++;
    setContext(null);
    setChecking(false);
    setError("");
    callbacks.current.onUploadOpenChange(false);
  }

  async function checkAuthority(generation: number): Promise<boolean> {
    if (!current(generation)) return false;
    const sequence = ++reads.current;
    const valid = () => current(generation) && sequence === reads.current;
    setChecking(true);
    try {
      const value = await api<{ project: Project }>(`/api/projects/${encodeURIComponent(projectId)}`);
      if (!valid()) return false;
      const project = value.project;
      if (!project || project.id !== projectId || !project.name?.trim() || project.deletedAt ||
        !isProjectRole(project.role))
        throw new ApiError("Project access could not be confirmed.");
      paused.current = false;
      setDenied(false);
      setError("");
      setContext(previous => previous?.epoch === generation ? { ...previous, projectName: project.name } : previous);
      return true;
    } catch (reason) {
      if (!valid()) return false;
      paused.current = true;
      setError(mediaError(reason));
      if (reason instanceof ApiError && [401, 403, 404, 410].includes(reason.status)) {
        // Retire private rows and upload callbacks; uploader recovery retains operation IDs only.
        setDenied(true);
        uploadEpoch.current++;
        setSaved(false);
        limit.current = null;
        setMetadata(null);
        setContext(previous => previous?.epoch === generation ? { ...previous, projectName: null } : previous);
        busy.current = false;
        try {
          await callbacks.current.onFailure(reason);
        } catch (failure) {
          if (valid()) setError(mediaError(failure));
        }
      }
      return false;
    } finally {
      if (valid()) setChecking(false);
    }
  }

  function openUpload() {
    if (!alive.current || scope.current !== projectId || callbacks.current.disabled || opened.current || limit.current?.projectId !== projectId) return;
    const maxFileBytes = limit.current.maxFileBytes;
    const generation = ++epoch.current;
    opened.current = true;
    paused.current = false;
    busy.current = false;
    // The parent must lock dismissal/navigation before the first permission read.
    callbacks.current.onUploadOpenChange(true);
    if (!current(generation)) return;
    setError("");
    setContext({ epoch: generation, maxFileBytes, projectName: null });
    void checkAuthority(generation);
  }

  // A paste or drop opens the same Project access check and upload review as Browse.
  // The bytes remain local until the user confirms the upload.
  useEffect(() => {
    if (pastedImage && !disabled && !denied && metadata?.projectId === projectId) openUpload();
  }, [pastedImage, metadata, projectId, disabled, denied]);

  const generation = context?.epoch;
  const uploadGeneration = uploadEpoch.current;
  const currentUpload = (generation: number) => current(generation) && uploadEpoch.current === uploadGeneration;
  return <section className="project-image-source-picker">
    <header className="project-image-source-heading">
      <div><h3><Images aria-hidden="true" />Project Library</h3><p>Choose a saved image or upload a new one.</p></div>
      <IconButton label="Upload images" ref={trigger} variant="neutral" disabled={disabled || !!context || metadata?.projectId !== projectId || denied} onClick={openUpload}><Upload aria-hidden="true" /></IconButton>
    </header>
    {!metadata && !denied && <p className="project-image-source-help">Upload is available after the current Project file limit is confirmed.</p>}
    {!denied && <ProjectMediaPicker projectId={projectId} currentAssetId={currentAssetId} selected={selected} selectionOrder={selectionOrder}
      disabled={disabled || !!context || paused.current}
      targetName={targetName} fillGallery={false} refreshKey={refresh}
      onMetadata={value => {
        if (!alive.current || scope.current !== projectId || paused.current) return;
        limit.current = value?.projectId === projectId ? value : null;
        setMetadata(limit.current);
      }}
      onChoose={asset => {
        if (!alive.current || scope.current !== projectId || callbacks.current.disabled || opened.current || paused.current) return;
        callbacks.current.onChoose(asset);
      }}
      onFailure={async reason => {
        if (!alive.current || scope.current !== projectId) return true;
        if (reason instanceof ApiError && [401, 403, 404, 410].includes(reason.status)) {
          paused.current = true;
          uploadEpoch.current++;
          busy.current = false;
          limit.current = null;
          setMetadata(null);
          setDenied(true);
          setSaved(false);
        }
        return callbacks.current.onFailure(reason);
      }} />}
    {saved && <p role="status">Images saved in this Project. Choose an image from the Library, then review this {targetName}. Clear search or filters if the saved image is not shown. No {targetName} has been added.</p>}
    {denied && !context && <div className="ossie-alert" role="alert">
      Project access could not be confirmed. Images and upload details are hidden.
      <IconButton label="Retry Project media" variant="neutral" disabled={disabled} onClick={() => {
        if (!alive.current || scope.current !== projectId || callbacks.current.disabled || opened.current) return;
        paused.current = false;
        setDenied(false);
        setRefresh(value => value + 1);
      }}><RefreshCw aria-hidden="true" /></IconButton>
    </div>}
    {context && context.projectName && !denied ? <MediaUploads key={`${projectId}:${context.epoch}`}
      pastedImage={pastedImage}
      projectId={projectId} projectName={context.projectName} maxFileBytes={context.maxFileBytes} authorityError={error}
      finalFocus={() => trigger.current?.isConnected ? trigger.current : null}
      checkAuthority={() => currentUpload(context.epoch) ? checkAuthority(context.epoch) : Promise.resolve(false)}
      onBusy={value => { if (currentUpload(context.epoch)) busy.current = value; }}
      onClose={() => { if (currentUpload(context.epoch)) close(context.epoch); }}
      onSaved={(asset, file) => {
        if (!currentUpload(context.epoch) || paused.current || asset.projectId !== projectId ||
          !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(asset.mimeType) ||
          !Number.isSafeInteger(asset.width) || asset.width <= 0 || !Number.isSafeInteger(asset.height) || asset.height <= 0) return;
        // Never substitute another file recovered from an earlier upload.
        if (pastedImage && file === pastedImage && onUploadedImage && !busy.current) {
          close(context.epoch);
          // Batch selection stays in the gallery, where this upload can be deselected.
          if (selectionOrder) setRefresh(value => value + 1);
          onUploadedImage(asset);
          return;
        }
        setSaved(true);
        setRefresh(value => value + 1);
      }} /> : context && generation !== undefined && <Dialog open onOpenChange={open => { if (!open) close(generation); }}>
      <DialogContent className="media-upload-dialog project-source-upload-dialog" finalFocus={() => trigger.current?.isConnected ? trigger.current : null}>
        <header className="project-source-upload-header"><DialogTitle>Upload Project images</DialogTitle></header>
        <div className="project-source-upload-body"><DialogDescription>Confirm Project access before choosing files. Uploaded images remain in the Project until you explicitly choose one for this {targetName}.</DialogDescription>
        {checking && <p role="status">Checking Project access…</p>}
        {error && <div className="ossie-alert" role="alert">{error}</div>}
        {denied && <p>Any unconfirmed upload must be checked in the Project Media Library after access is restored. Closing this view does not confirm or cancel an upload.</p>}
        </div>
        <footer className="project-source-upload-footer">
          <IconButton label={denied ? "Close upload view" : "Cancel upload"} variant="neutral" onClick={() => close(generation)}><ArrowLeft aria-hidden="true" /></IconButton>
          {error && <IconButton label="Retry Project access" disabled={checking} onClick={() => void checkAuthority(generation)}><RefreshCw aria-hidden="true" /></IconButton>}
        </footer>
      </DialogContent>
    </Dialog>}
  </section>;
}
