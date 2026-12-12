import "./project-action-dialog.css";
import { useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Upload as UploadIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { api, ApiError } from "./api";
import {
  mediaBytes,
  mediaError,
  mediaUUID,
  type MediaAsset,
} from "./media-types";
type Upload = {
  id: string;
  file?: File;
  state:
    | "queued"
    | "uploading"
    | "processing"
    | "unknown"
    | "checking"
    | "failed"
    | "done"
    | "cancelled";
  progress: number;
  error?: string;
  asset?: MediaAsset;
  duplicate?: boolean;
};
const unresolved = (row: Upload) =>
  ["uploading", "processing", "unknown", "checking"].includes(row.state);
const blocking = (row: Upload) => row.state === "queued" || unresolved(row);
const supportedFile = (file: File) =>
  /\.(png|jpe?g|webp|gif)$/i.test(file.name) &&
  (!file.type ||
    ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type));
export function MediaUploads({
  projectId,
  projectName,
  maxFileBytes,
  authorityError,
  onClose,
  onBusy,
  onSaved,
  checkAuthority,
  finalFocus,
  pastedImage,
}: {
  projectId: string;
  projectName: string;
  maxFileBytes: number;
  authorityError: string;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
  onSaved: (asset: MediaAsset, file?: File) => void;
  checkAuthority: () => Promise<boolean>;
  finalFocus: () => HTMLElement | null;
  pastedImage?: File;
}) {
  const key = `ossie:media-upload-operations:${projectId}`;
  const [rows, setRows] = useState<Upload[]>(() => {
    try {
      const ids = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      return Array.isArray(ids)
        ? ids
            .filter((id) => typeof id === "string" && mediaUUID.test(id))
            .map((id) => ({ id, state: "unknown", progress: 0 }))
        : [];
    } catch {
      return [];
    }
  });
  const current = useRef(rows);
  const alive = useRef(false);
  const epoch = useRef(0);
  const active = useRef<{ id: string; xhr: XMLHttpRequest } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const browse = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState("");
  const [previewState, setPreviewState] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    if (!pastedImage || pastedImage.size > maxFileBytes) return;
    const src = URL.createObjectURL(pastedImage);
    setPreview(src);
    return () => URL.revokeObjectURL(src);
  }, [pastedImage, maxFileBytes]);
  const callbacks = useRef({ onBusy, onSaved, checkAuthority });
  callbacks.current = { onBusy, onSaved, checkAuthority };
  const base = `/api/projects/${encodeURIComponent(projectId)}/media/uploads`;
  function publish(next: Upload[]) {
    current.current = next;
    setRows(next);
    callbacks.current.onBusy(next.some(blocking));
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify(next.filter(unresolved).map((row) => row.id)),
      );
    } catch {
      /* Files and filenames never enter recovery storage. */
    }
  }
  function update(id: string, change: Partial<Upload>) {
    if (alive.current)
      publish(
        current.current.map((row) =>
          row.id === id ? { ...row, ...change } : row,
        ),
      );
  }
  useEffect(() => {
    alive.current = true;
    callbacks.current.onBusy(current.current.some(blocking));
    return () => {
      alive.current = false;
      epoch.current++;
      active.current?.xhr.abort();
      active.current = null;
    };
  }, []);
  useEffect(() => {
    if (
      authorityError ||
      active.current ||
      current.current.some((row) => row.state === "checking")
    )
      return;
    const next = rows.find((row) => row.state === "queued");
    if (next) send(next);
  }, [rows, authorityError]);
  function choose(files: FileList | File[] | null) {
    if (!files || authorityError) return;
    const next = Array.from(files).map((file) => {
      const supported = supportedFile(file);
      return {
        id: crypto.randomUUID(),
        file,
        state: !supported || file.size > maxFileBytes ? "failed" : "queued",
        progress: 0,
        error: !supported
          ? "Choose PNG, JPEG, WebP or GIF."
          : file.size > maxFileBytes
            ? `This file exceeds the ${mediaBytes(maxFileBytes)} limit. Resize and choose it again.`
            : undefined,
      } as Upload;
    });
    publish([...current.current, ...next]);
  }
  function send(row: Upload) {
    if (!row.file || authorityError || active.current) return;
    const generation = epoch.current;
    const xhr = new XMLHttpRequest();
    active.current = { id: row.id, xhr };
    update(row.id, { state: "uploading", progress: 0, error: undefined });
    const type =
      row.file.type ||
      (
        {
          png: "image/png",
          jpg: "image/jpeg",
          jpeg: "image/jpeg",
          webp: "image/webp",
          gif: "image/gif",
        } as Record<string, string>
      )[row.file.name.split(".").pop()!.toLowerCase()]!;
    xhr.open(
      "POST",
      `${base}/${row.id}?filename=${encodeURIComponent(row.file.name)}`,
    );
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", type);
    const valid = () =>
      alive.current &&
      epoch.current === generation &&
      active.current?.xhr === xhr;
    xhr.upload.onload = () => {
      if (valid()) update(row.id, { progress: 100, state: "processing" });
    };
    xhr.upload.onprogress = (event) => {
      if (valid() && event.lengthComputable)
        update(row.id, {
          progress: Math.min(
            100,
            Math.floor((event.loaded / event.total) * 100),
          ),
          state: event.loaded === event.total ? "processing" : "uploading",
        });
    };
    const finish = () => {
      if (active.current?.id === row.id) active.current = null;
    };
    xhr.onload = () => {
      if (!valid()) return;
      finish();
      let value;
      try {
        value = JSON.parse(xhr.responseText);
      } catch {
        update(row.id, {
          state: "unknown",
          error:
            "The server response could not be confirmed. Check upload status.",
        });
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300 && value.asset) {
        update(row.id, {
          state: "done",
          progress: 100,
          asset: value.asset,
          duplicate: value.duplicate,
        });
        callbacks.current.onSaved(value.asset, row.file);
      } else if (!xhr.status || xhr.status >= 500)
        update(row.id, {
          state: "unknown",
          error:
            "The result is unconfirmed. Check upload status before retrying.",
        });
      else {
        update(row.id, {
          state: "failed",
          error: value.error || "Upload rejected.",
        });
        if ([401, 403, 404].includes(xhr.status))
          void callbacks.current.checkAuthority();
      }
    };
    xhr.onerror = xhr.onabort = () => {
      if (!valid()) return;
      finish();
      update(row.id, {
        state: "unknown",
        error:
          "The connection ended or upload was aborted. The server may still have saved it; check status before retrying.",
      });
    };
    xhr.send(row.file);
  }
  async function check(row: Upload) {
    if (
      current.current.find((item) => item.id === row.id)?.state !== "unknown" ||
      active.current?.id === row.id
    )
      return;
    const generation = epoch.current;
    update(row.id, { state: "checking", error: undefined });
    try {
      const allowed = await callbacks.current.checkAuthority();
      // A containing review can retire while its permission read is pending.
      if (!alive.current || epoch.current !== generation) return;
      if (!allowed) {
        update(row.id, {
          state: "unknown",
          error:
            "Project access could not be refreshed. Check again before retrying.",
        });
        return;
      }
      const value = await api<{
        asset: MediaAsset | null;
        duplicate?: boolean;
      }>(`${base}/${row.id}`);
      if (!alive.current || epoch.current !== generation) return;
      if (value.asset) {
        update(row.id, {
          state: "done",
          asset: value.asset,
          duplicate: value.duplicate,
          progress: 100,
        });
        callbacks.current.onSaved(value.asset, row.file);
      } else
        update(row.id, {
          state: "failed",
          error: row.file
            ? "No upload was committed. You can retry this file with the same operation identity."
            : "No upload was committed. The file is no longer in memory; choose it again if needed.",
        });
    } catch (failure) {
      if (!alive.current || epoch.current !== generation) return;
      if (failure instanceof ApiError && failure.status === 410)
        update(row.id, {
          state: "cancelled",
          error:
            "This result is no longer available. It cannot be recreated by retrying this operation.",
        });
      else {
        update(row.id, { state: "unknown", error: mediaError(failure) });
        if (
          failure instanceof ApiError &&
          [401, 403, 404].includes(failure.status)
        )
          await callbacks.current.checkAuthority();
      }
    }
  }
  const blocked =
    rows.some(unresolved) || rows.some((row) => row.state === "queued");
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !blocked) onClose();
      }}
    >
      <DialogContent
        className="media-upload-dialog project-action-dialog"
        showCloseButton={!blocked}
        initialFocus={browse}
        finalFocus={finalFocus}
      >
        <header className="project-action-header">
          <DialogTitle>{pastedImage ? "Upload screenshot" : "Upload images"}</DialogTitle>
        <DialogDescription>
          {pastedImage ? `Save this image in ${projectName}, then review it before attaching it to the Step.` : `Add images to ${projectName}.`}
        </DialogDescription>
          </header>
          <div className="project-action-body">
        {authorityError && (
          <div className="ossie-alert" role="alert">
            Access refresh failed: {authorityError}. New requests are paused.
            <Button
              variant="neutral"
              onClick={() => void callbacks.current.checkAuthority()}
            >
              Retry access refresh
            </Button>
          </div>
        )}
        {pastedImage ? (
          pastedImage.size > maxFileBytes ?
            <p className="form-error" role="alert">This image exceeds the {mediaBytes(maxFileBytes)} limit.</p>
            : <>
              {preview && <img src={preview} alt="Screenshot preview" style={{ maxWidth: "100%", maxHeight: "45dvh", marginInline: "auto" }}
                onLoad={() => setPreviewState("ready")} onError={() => setPreviewState("failed")} />}
              {previewState === "failed" && <p className="form-error" role="alert">Could not open this image. Try another screenshot.</p>}
            </>
        ) : <div
          className="media-drop-zone"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            choose(event.dataTransfer.files);
          }}
        >
          <p>Drop images here</p>
          <Button
            ref={browse}
            type="button"
            disabled={!!authorityError}
            onClick={() => picker.current?.click()}
          >
            Choose files
          </Button>
          <p className="media-upload-formats">
            PNG, JPEG, WebP or GIF · {mediaBytes(maxFileBytes)} per file
          </p>
          <input
            ref={picker}
            hidden
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={!!authorityError}
            aria-label="Choose images to upload"
            onChange={(event) => {
              choose(event.target.files);
              event.target.value = "";
            }}
          />
        </div>}
        {rows.length > 0 && (
          <p role="status">
            {rows.filter((row) => row.state === "done").length} of {rows.length}{" "}
            saved
            {rows.some(unresolved) &&
              ` · ${rows.filter(unresolved).length} awaiting confirmation`}
          </p>
        )}
        {rows.length > 0 && (
          <VirtualList
            items={rows}
            getKey={(row) => row.id}
            total={rows.length}
            resetKey={"queue"}
            label="Upload queue"
            renderItem={(row) => (
              <article className="media-upload-row">
                <div>
                  <strong>
                    {row.file?.name ?? "Unconfirmed upload operation"}
                  </strong>
                  <p>
                    {row.file
                      ? mediaBytes(row.file.size)
                      : "Recovered operation · original file is no longer in memory"}
                  </p>
                  <p role="status">
                    {row.state === "processing"
                      ? "Bytes sent · processing on server…"
                      : row.state === "uploading"
                        ? `${row.progress}% of bytes sent`
                        : row.state === "done"
                          ? row.duplicate
                            ? "Existing identical asset reused"
                            : "Added to Media Library"
                          : row.state}
                  </p>
                  {row.error && (
                    <p className="form-error" role="alert">
                      {row.error}
                    </p>
                  )}
                  {row.state === "uploading" && (
                    <progress
                      value={row.progress}
                      max={100}
                      aria-label={`Bytes sent for ${row.file?.name}`}
                    />
                  )}
                </div>
                <div className="media-actions">
                  {row.state === "unknown" && (
                    <Button variant="neutral" onClick={() => void check(row)}>
                      Check upload status
                    </Button>
                  )}
                  {row.state === "failed" &&
                    row.file &&
                    row.file.size <= maxFileBytes &&
                    supportedFile(row.file) && (
                      <Button
                        variant="neutral"
                        disabled={!!authorityError}
                        onClick={() =>
                          update(row.id, { state: "queued", error: undefined })
                        }
                      >
                        Retry file
                      </Button>
                    )}
                  {["uploading", "processing"].includes(row.state) && (
                    <Button
                      variant="neutral"
                      onClick={() =>
                        active.current?.id === row.id &&
                        active.current.xhr.abort()
                      }
                    >
                      Abort request
                    </Button>
                  )}
                  {row.state === "queued" && (
                    <Button
                      variant="neutral"
                      onClick={() => update(row.id, { state: "cancelled" })}
                    >
                      Cancel queued file
                    </Button>
                  )}
                </div>
              </article>
            )}
          />
        )}
        {rows.some(unresolved) && (
          <p>
            Stopping an upload may not cancel it. Check unconfirmed uploads before
            retrying or leaving.
          </p>
        )}
        <p className="media-upload-retention">Saved images stay in this Project.</p>
        </div>
          <DialogFooter className="project-action-footer media-upload-actions">
          <IconButton ref={pastedImage ? browse : undefined} label={pastedImage ? "Cancel upload" : "Done"} disabled={blocked} onClick={onClose}>
            <BackActionIcon />
          </IconButton>
          {pastedImage && !rows.some(row => row.file === pastedImage && row.state !== "cancelled") && (
            <IconButton label="Upload screenshot" disabled={blocked || !!authorityError || previewState !== "ready"}
              onClick={() => choose([pastedImage])}><UploadIcon aria-hidden="true" /></IconButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
