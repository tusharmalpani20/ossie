import { expect, test } from "bun:test";
import { sourceRef, toolInputs } from "./contracts";
import { toolIds } from "./policy";

const content = "01M00000000000000000000000";
const node = "01M00000000000000000000001";
const operation_id = "102756be-e126-4f66-8086-bc2db0cef4ce";
const draft = { kind: "draft", content_id: content, generation: 1, revision: 0, draft_digest: "a".repeat(64) };
const history = { kind: "history", content_id: content, history_id: node };

test("every named tool has input validation and search requires only a query", () => {
  expect(Object.keys(toolInputs).sort()).toEqual([...toolIds].sort());
  expect(toolInputs.search.safeParse({ query: "capture" }).success).toBe(true);
  expect(toolInputs.search.safeParse({ query: "capture", organization_id: content }).success).toBe(false);
  expect(sourceRef.safeParse({ ...draft, publication_id: node }).success).toBe(false);
});

test("draft edits reject unrelated fields and empty patches", () => {
  const edit = {
    operation_id, content_id: content, block_id: node, generation: 1, revision: 0,
    draft_digest: draft.draft_digest, target_digest: "b".repeat(64),
  };
  expect(toolInputs.update_document_block.safeParse({ ...edit, patch: { type: "step", body: "Updated" } }).success).toBe(true);
  expect(toolInputs.update_document_block.safeParse({ ...edit, patch: { type: "step", asset_id: node } }).success).toBe(false);
  expect(toolInputs.update_document_block.safeParse({ ...edit, patch: { type: "step" } }).success).toBe(false);
});

test("an unknown create outcome can be checked using the original proposal", () => {
  const proposal = {
    tool: "create_draft",
    arguments: { kind: "document", project_id: content, operation_id, title: "Guide" },
  };
  expect(toolInputs.get_operation_status.safeParse({ proposal }).success).toBe(true);
  expect(toolInputs.get_operation_status.safeParse({ operation_id }).success).toBe(true);
});

test("history cannot be substituted into export and reuse requires a saved source locator", () => {
  const options = { includeContents: true, includeCaptions: false, themeColors: true };
  expect(toolInputs.export_document.safeParse({ operation_id, source: draft, options, format: "html" }).success).toBe(true);
  expect(toolInputs.export_document.safeParse({ operation_id, source: history, options, format: "html" }).success).toBe(false);
  const create = (image: unknown) => ({
    operation_id, project_id: content, title: "A guide", kind: "document",
    initial_content: { sections: [{ title: "Steps", blocks: [{ type: "step", title: "Open", body: "", image }] }] },
  });
  expect(toolInputs.create_draft.safeParse(create({ asset_id: node })).success).toBe(false);
  expect(toolInputs.create_draft.safeParse(create({ source: draft, node_id: node })).success).toBe(true);
});

test("screenshot upload is bounded and draft attachment requires an exact receipt", () => {
  const upload = { operation_id, project_id: content, filename: "screen.png", mime_type: "image/png", data_base64: "AA==" };
  expect(toolInputs.upload_screenshot?.safeParse(upload).success).toBe(true);
  expect(toolInputs.upload_screenshot.safeParse({ ...upload, data_base64: "data:image/png;base64,AA==" }).success).toBe(false);
  expect(toolInputs.upload_screenshot.safeParse({ ...upload, data_base64: "AAAA".repeat(250_000) }).success).toBe(false);
  expect(toolInputs.upload_screenshot.safeParse({ ...upload, filename: "../screen.png" }).success).toBe(false);
  expect(toolInputs.get_operation_status.safeParse({ proposal: { tool: "upload_screenshot", arguments: upload } }).success).toBe(true);
  const create = (image: unknown) => ({
    operation_id, project_id: content, title: "A Demo", kind: "demo",
    initial_content: { chapters: [{ title: "Start", screens: [{ type: "screenshot", title: "Open", guides: [], image }] }] },
  });
  expect(toolInputs.create_draft.safeParse(create({ upload_operation_id: operation_id })).success).toBe(false);
  expect(toolInputs.create_draft.safeParse(create({ upload_operation_id: operation_id, proposal_digest: "b".repeat(64) })).success).toBe(true);
});

test("Document screenshot edits validate optional annotation appearance", () => {
  const edit = {
    operation_id, content_id: content, node_id: node, generation: 1, revision: 0,
    draft_digest: draft.draft_digest, target_digest: "b".repeat(64),
  };
  const box = { type: "box", label: "Target", x: 0.1, y: 0.1, width: 0.1, height: 0.1 };
  const parse = (mark: unknown) => toolInputs.edit_draft_screenshot.safeParse({
    ...edit, patch: { type: "annotations", marks: [mark] },
  });
  expect(parse(box).success).toBe(true);
  expect(parse({ ...box, color: "primary", placement: "right" }).success).toBe(true);
  expect(parse({ ...box, color: "red" }).success).toBe(false);
  expect(parse({ ...box, placement: "auto" }).success).toBe(false);
  expect(parse({ ...box, type: "blur", color: "primary" }).success).toBe(false);
});
