import type { SQL, TransactionSQL } from "bun";
import { constants } from "node:fs";
import { link, lstat, open, unlink } from "node:fs/promises";
import { createHash } from "node:crypto";
import { isAbsolute, relative, resolve } from "node:path";
import { sourceRef, toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import { documentExportFilename, type DocumentExportProposal } from "@ossie/shared";
import { ApiError } from "../core";
import { acquireDocumentExportPreparation, documentExportLimits, DocumentExportLimitError, type DocumentExportLimits } from "../document-export-limits";
import { prepareDocumentExportForActor, readDocumentExportAppearance, type DocumentExportScope } from "../document-export-source";
import { buildDocumentHtmlArchive } from "../document-html-export";
import { buildDocumentMarkdownArchive } from "../document-markdown-export";
import { buildDocumentPdf } from "../document-pdf-export";
import { ensureMediaRoot, type MediaStorage } from "../media-storage";
import { withMcpAuthority } from "./access-credentials";
import { claimMcpArtifact, failMcpArtifact, finalizeMcpArtifact, mcpExportStorageBudget, readMcpArtifactState, reserveMcpArtifact } from "./artifact-lifecycle";
import type { LockedMcpAuthority } from "./authority";
import { lockMcpContent, readMcpContentSource } from "./content-source";
import { mcpProposalDigest, readMcpOperation } from "./operation-ledger";
import type { OperationReceiptGuard } from "./operation-status";

type Input = ToolInput<"export_document">;
type Credential = Parameters<typeof withMcpAuthority>[1];
type Job = Awaited<ReturnType<typeof claimMcpArtifact>>;
export type McpExportStorage = { storageRoot: string; budgetBytes: number };
const unavailable = () => new ApiError(503, "This private export is temporarily unavailable.");

export function mcpExportStorageConfig(options: { storageRoot?: string; budgetBytes?: number } = {}, mediaRoot?: string): McpExportStorage {
  const configured = options.storageRoot ?? Bun.env.MCP_EXPORT_ROOT;
  if (!configured && Bun.env.NODE_ENV === "production") throw new Error("Set MCP_EXPORT_ROOT for private exports.");
  const root = configured ?? resolve("storage/mcp-exports");
  if (!isAbsolute(root) || resolve(root) === "/") throw new Error("Private exports require an absolute private directory.");
  const storageRoot = resolve(root), budgetBytes = options.budgetBytes ?? mcpExportStorageBudget();
  if (!Number.isSafeInteger(budgetBytes) || budgetBytes < 1) throw new Error("Invalid private export storage budget.");
  if (mediaRoot) {
    const path = relative(resolve(mediaRoot), storageRoot);
    const reverse = relative(storageRoot, resolve(mediaRoot));
    const outside = (value: string) => value === ".." || value.startsWith("../");
    if (!outside(path) || !outside(reverse)) {
      throw new Error("Private export storage must be separate from Project media.");
    }
  }
  return { storageRoot, budgetBytes };
}

export function mcpArtifactFilePath(storage: McpExportStorage, fileKey: string) {
  if (!/^[0-9a-f]{64}$/.test(fileKey)) throw new Error("Invalid private artifact key.");
  return `${storage.storageRoot}/${fileKey}`;
}

function temporaryPath(storage: McpExportStorage, job: Job) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(job.lease)) throw new Error("Invalid private export lease.");
  return `${mcpArtifactFilePath(storage, job.fileKey)}.${job.lease}.tmp`;
}

async function syncRoot(storage: McpExportStorage) {
  const directory = await open(storage.storageRoot, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { await directory.sync(); } finally { await directory.close(); }
}

async function verifyFile(path: string, expected: { bytes: number; checksum: string }, signal?: AbortSignal) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.size !== expected.bytes || stat.size < 1) throw unavailable();
    const hash = createHash("sha256"), chunk = Buffer.alloc(Math.min(64 * 1024, expected.bytes));
    let position = 0;
    while (position < expected.bytes) {
      signal?.throwIfAborted();
      const { bytesRead } = await file.read(chunk, 0, Math.min(chunk.length, expected.bytes - position), position);
      if (!bytesRead) throw unavailable();
      hash.update(chunk.subarray(0, bytesRead)); position += bytesRead;
    }
    const tail = Buffer.alloc(1);
    if ((await file.read(tail, 0, 1, position)).bytesRead || hash.digest("hex") !== expected.checksum) throw unavailable();
    const retained = await lstat(path);
    if (!retained.isFile() || retained.isSymbolicLink() || retained.dev !== stat.dev || retained.ino !== stat.ino) throw unavailable();
  } finally { await file.close(); }
}

/** The result is metadata only; private storage paths never enter an MCP receipt. */
export function mcpExportReceiptGuard(storage: McpExportStorage): OperationReceiptGuard {
  return async (tx, authority, result, policy) => {
    if (Object.keys(result).length === 1 && result.error === "This private export did not complete.") return result;
    const source = sourceRef.safeParse(result.source);
    if (!source.success || source.data.kind === "history" || typeof result.artifact_id !== "string" ||
        !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(result.artifact_id)) throw unavailable();
    const restricted = { ...authority, configured: policy, issued: policy, remaining: policy };
    const stored = await readMcpArtifactState(tx, restricted, result.artifact_id);
    if (stored.format !== result.format || stored.filename !== result.filename || stored.checksum !== result.sha256 ||
        stored.byte_size !== result.bytes || stored.project_id !== result.project_id ||
        stored.content_id !== result.content_id || stored.expires_at.toISOString() !== result.expires_at ||
        mcpProposalDigest(stored.source) !== mcpProposalDigest(source.data)) throw unavailable();
    await verifyFile(mcpArtifactFilePath(storage, stored.file_key), { bytes: stored.byte_size, checksum: stored.checksum });
    await authority.assertCurrent(tx);
    return result;
  };
}

async function scopeForExport(tx: TransactionSQL, authority: LockedMcpAuthority, input: Input): Promise<DocumentExportScope> {
  const snapshot = await readMcpContentSource(tx, authority, "export_document", input.source);
  if (snapshot.content.kind !== "document") throw new ApiError(404, "This Document export source is unavailable.");
  const [stored] = await tx`SELECT generation AS "draftGeneration",revision AS "draftRevision",
    schema_version AS "schemaVersion",encoded_state AS state FROM content_drafts
    WHERE content_id=${snapshot.content.id} AND project_id=${snapshot.content.projectId} FOR UPDATE`;
  if (!stored || stored.schemaVersion !== 1 || stored.draftGeneration !== snapshot.content.generation ||
      stored.draftRevision !== snapshot.content.revision) throw unavailable();
  return { ...snapshot.content, ...stored, savedAt: snapshot.content.updatedAt,
    ...await readDocumentExportAppearance(tx, snapshot.content.organizationId) };
}

function resolvedProposal(input: Input, appearance: Pick<DocumentExportScope, "theme" | "fontPair">): DocumentExportProposal {
  const source = input.source.kind === "publication"
    ? { kind: "publication" as const, publicationId: input.source.publication_id }
    : { kind: "draft" as const, generation: input.source.generation, revision: input.source.revision, draftDigest: input.source.draft_digest };
  const common = { source, publicationTheme: appearance.theme, publicationFontPair: appearance.fontPair,
    options: { ...input.options, includeSourceLinks: false } };
  return input.format === "pdf" ? { ...common, format: "pdf", pdf: input.pdf } : { ...common, format: input.format };
}

/** Render exact authorized native input, then durably finalize one private artifact. No public route is mounted here. */
export async function runMcpDocumentExport(
  db: SQL, credential: Credential, value: Input, media: MediaStorage, storage: McpExportStorage,
  signal: AbortSignal, limits: DocumentExportLimits = documentExportLimits(),
) {
  const parsed = toolInputs.export_document.safeParse(value);
  if (!parsed.success) throw new ApiError(422, "Choose an exact Document source and supported export options.");
  const input = parsed.data;
  const identity = { operationId: input.operation_id, tool: "export_document" as const,
    proposalDigest: mcpProposalDigest({ tool: "export_document", arguments: input }), target: { content_id: input.source.content_id } };
  const guard = mcpExportReceiptGuard(storage);
  let release: (() => void) | null = null, job: Job | undefined;
  try {
    signal.throwIfAborted();
    const admission = await withMcpAuthority(db, credential, async (tx, authority) => {
      const prior = await readMcpOperation(tx, authority, identity, (result, policy) => guard(tx, authority, result, policy), () => false);
      if (prior.state !== "absent") {
        // Even a non-sensitive running/failed receipt is an export invocation,
        // not a way around current tool/source/Project permission checks.
        await lockMcpContent(tx, authority, "export_document", input.source.content_id,
          [input.source.kind === "draft" ? "draft:read" : "content:read"]);
        return { mode: "recovery" as const, prior };
      }
      release = acquireDocumentExportPreparation(limits);
      if (!release) throw new ApiError(503, "Export preparation is busy. Try again.");
      const scope = await scopeForExport(tx, authority, input), proposal = resolvedProposal(input, scope);
      const reserved = await reserveMcpArtifact(tx, authority, { operationId: input.operation_id, digest: identity.proposalDigest,
        source: input.source, projectId: scope.projectId, format: input.format,
        resolved: proposal, maxBytes: limits.maxOutputBytes, budget: storage.budgetBytes });
      return { mode: "render" as const, job: await claimMcpArtifact(tx, authority, reserved.id), proposal };
    });
    if (admission.mode === "recovery") return admission.prior;
    job = admission.job;
    const native = await withMcpAuthority(db, credential, (tx, authority) => prepareDocumentExportForActor(
      tx, media, authority, input.source.content_id, admission.proposal, limits, signal,
      async prepared => prepared, current => scopeForExport(current, authority, input),
    ));
    // Rendering is bounded independently. Keep account and tenant locks only
    // while taking the verified input snapshot and while sealing the result.
    const output = input.format === "pdf" ? await buildDocumentPdf(native, input.pdf, limits, signal)
      : input.format === "markdown" ? await buildDocumentMarkdownArchive(native, limits, signal)
      : await buildDocumentHtmlArchive(native, limits, signal);
    if (!output.bytes.length || output.bytes.length > limits.maxOutputBytes ||
        output.filename !== documentExportFilename(native.draft.title, admission.proposal.source, input.format)) throw new DocumentExportLimitError();
    const prefix = Buffer.from(output.bytes.subarray(0, 5)).toString();
    if (input.format === "pdf" ? prefix !== "%PDF-" : !prefix.startsWith("PK")) throw unavailable();
    const rendered = { ...output, checksum: createHash("sha256").update(output.bytes).digest("hex") };
    signal.throwIfAborted();
    await ensureMediaRoot({ storageRoot: storage.storageRoot, maxFileBytes: limits.maxOutputBytes });
    const temporary = temporaryPath(storage, job);
    const file = await open(temporary, constants.O_RDWR | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await file.writeFile(rendered.bytes); await file.sync(); } finally { await file.close(); }
    await verifyFile(temporary, { bytes: rendered.bytes.length, checksum: rendered.checksum }, signal);
    return await withMcpAuthority(db, credential, async (tx, authority) => {
      signal.throwIfAborted();
      const scope = await scopeForExport(tx, authority, input);
      if (mcpProposalDigest(resolvedProposal(input, scope)) !== mcpProposalDigest(admission.proposal)) {
        throw new ApiError(409, "The saved export appearance changed. Review it before exporting.");
      }
      const result = await finalizeMcpArtifact(tx, authority, job!,
        { bytes: rendered.bytes.length, checksum: rendered.checksum, filename: rendered.filename },
        { operation_id: input.operation_id, proposal_digest: identity.proposalDigest, source: input.source,
          content_id: input.source.content_id, project_id: scope.projectId,
          format: input.format, resolved_context: admission.proposal },
        async () => {
          signal.throwIfAborted();
          // The artifact row/lease is locked before this placement. Expiry cleanup
          // cannot unlink this key while its verified bytes become ready.
          await link(temporary, mcpArtifactFilePath(storage, job!.fileKey));
          await unlink(temporary);
          await syncRoot(storage);
        });
      signal.throwIfAborted();
      return { state: "committed" as const, result };
    });
  } catch (error) {
    if (job) {
      // Authorization loss may prevent this immediate transition; the durable
      // lease then retires through maintenance. Never delete a possibly committed file.
      await withMcpAuthority(db, credential, (tx, authority) => failMcpArtifact(tx, authority, job!)).catch(() => {});
    }
    throw error;
  } finally {
    if (job) await unlink(temporaryPath(storage, job)).catch(() => {});
    (release as (() => void) | null)?.();
  }
}
