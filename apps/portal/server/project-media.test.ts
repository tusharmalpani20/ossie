import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, readdir, stat, mkdir } from "node:fs/promises";
import sharp from "sharp";
import type { SQL } from "bun";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { cleanupMediaFiles, newStorageKey, writeMediaFile, mediaStorageConfig, verifyMediaStorage } from "./media-storage";
import { protectMediaReference } from "./media-assets";
import { purgeExpiredProjects } from "./project-maintenance";
import { seedStepScreenshotCaptureReceipt } from "./step-screenshot-capture-lifecycle-test-fixture";

let fixture: ReturnType<typeof createHttpFixture>;
let db: SQL;
let root: string;
beforeAll(async () => {
  root = await mkdtemp("/tmp/ossie-media-test-");
  fixture = createHttpFixture({ storageRoot: root, maxFileBytes: 2048 });
  await fixture.setup();
  db = fixture.db;
});

test("byte validation rejects unsupported, mismatched, truncated and oversized uploads without assets", async () => {
  const { actor, id } = await project("media-invalid");
  const bytes = await image();
  for (const [content, mime, expected] of [
    [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), "image/svg+xml", 415],
    [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), "image/png", 422],
    [bytes, "image/jpeg", 422], [bytes.subarray(0, 30), "image/png", 422],
    [Buffer.alloc(2049), "image/png", 413],
  ] as const) expect((await upload(id, actor.client, content, crypto.randomUUID(), "bad.png", mime)).status).toBe(expected);
  const denied = await fetch(`${fixture.origin}/api/projects/${id}/media/uploads/${crypto.randomUUID()}?filename=x.png`, {
    method: "POST", headers: { cookie: actor.client.cookie, origin: "https://outside.example", "Content-Type": "image/png" }, body: bytes,
  });
  expect(denied.status).toBe(403);
  expect((await fixture.request(`/api/projects/${id}/media`, actor.client)).data.totalAll).toBe(0);
  expect(await db`SELECT id FROM media_upload_operations WHERE project_id=${id}`).toHaveLength(0);
});

test("configured upload limit accepts its exact boundary and rejects oversized declared and streamed bodies", async () => {
  const { actor, org, id } = await project("media-size-boundary");
  const member = await fixture.signup("media-size-boundary-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${id}/members`, actor.client, { userId: member.userId })).status).toBe(200);
  // A complete PNG with trailing padding exercises byte size without changing decoding.
  const png = await image();
  const limit = 2048;
  const atLimit = Buffer.concat([png, Buffer.alloc(limit - png.byteLength)]);
  for (const client of [actor.client, member.client]) {
    expect((await fixture.request(`/api/projects/${id}/media`, client)).data.maxFileBytes).toBe(limit);
    const accepted = await upload(id, client, atLimit);
    expect([200, 201]).toContain(accepted.status);
    expect(accepted.data.asset.byteSize).toBe(limit);
    for (const size of [limit + 1, limit * 4]) {
      const bytes = Buffer.concat([atLimit, Buffer.alloc(size - limit)]);
      expect((await upload(id, client, bytes)).status).toBe(413);
      const streamed = await fetch(`${fixture.origin}/api/projects/${id}/media/uploads/${crypto.randomUUID()}?filename=stream.png`, {
        method: "POST",
        headers: { cookie: client.cookie, origin: fixture.origin, "Content-Type": "image/png" },
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(bytes.subarray(0, limit));
            controller.enqueue(bytes.subarray(limit));
            controller.close();
          },
        }),
      });
      expect(streamed.status).toBe(413);
    }
  }
  expect((await fixture.request(`/api/projects/${id}/media`, actor.client)).data.totalAll).toBe(1);
  expect(await db`SELECT id FROM media_upload_operations WHERE project_id=${id}`).toHaveLength(2);
});

test("JPEG orientation, WebP and all GIF frames decode while originals remain unchanged", async () => {
  const { actor, id } = await project("media-formats");
  const base = sharp({ create: { width: 20, height: 12, channels: 4, background: "pink" } });
  const jpeg = await base.clone().jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const webp = await base.clone().webp().toBuffer();
  const gif = await sharp(Buffer.concat([Buffer.alloc(20 * 12 * 3, 80), Buffer.alloc(20 * 12 * 3, 200)]),
    { raw: { width: 20, height: 24, channels: 3, pageHeight: 12 } }).gif({ delay: [100, 100], loop: 0 }).toBuffer();
  for (const [bytes, mime, filename, width, height] of [[jpeg, "image/jpeg", "rotated.jpg", 12, 20], [webp, "image/webp", "test.webp", 20, 12], [gif, "image/gif", "animation.gif", 20, 12]] as const) {
    const saved = await upload(id, actor.client, bytes, crypto.randomUUID(), filename, mime);
    expect(saved.status).toBe(201);
    expect(saved.data.asset).toMatchObject({ width, height, mimeType: mime });
    const result = await fetch(`${fixture.origin}/api/projects/${id}/media/${saved.data.asset.id}/original`, { headers: { cookie: actor.client.cookie } });
    expect(Buffer.from(await result.arrayBuffer())).toEqual(bytes);
  }
  // Preserve the first complete frame but truncate the following frame data.
  expect((await upload(id, actor.client, gif.subarray(0, gif.length - 12), crypto.randomUUID(), "broken.gif", "image/gif")).status).toBe(422);
});

test("SHA reuse and actor operation replay preserve metadata and prevent resurrection after deletion", async () => {
  const { actor, id } = await project("media-duplicates");
  const bytes = await image("green");
  const [first, second] = await Promise.all([upload(id, actor.client, bytes), upload(id, actor.client, bytes)]);
  expect([first.status, second.status].sort()).toEqual([200, 201]);
  expect(first.data.asset.id).toBe(second.data.asset.id);
  const asset = first.data.asset;
  const changed = await fixture.request(`/api/projects/${id}/media/${asset.id}/metadata`, actor.client, { revision: 1, title: "Useful green", altText: "A green rectangle" });
  expect(changed.status).toBe(200);
  const replay = await upload(id, actor.client, bytes, first.operationId);
  expect(replay.status).toBe(200);
  expect(replay.data.asset.title).toBe("Useful green");
  expect((await upload(id, actor.client, await image("blue"), first.operationId)).status).toBe(409);
  expect(await db`SELECT id FROM audit_events WHERE project_id=${id} AND operation='media.uploaded'`).toHaveLength(1);
  expect((await fixture.request(`/api/projects/${id}/media/${asset.id}/delete`, actor.client, { revision: 1 })).status).toBe(409);
  expect((await fixture.request(`/api/projects/${id}/media/${asset.id}/delete`, actor.client, { revision: 2 })).status).toBe(200);
  expect((await fixture.request(`/api/projects/${id}/media/uploads/${first.operationId}`, actor.client)).status).toBe(410);
  expect((await upload(id, actor.client, bytes, first.operationId)).status).toBe(410);
  const tombstones = await db`SELECT project_id,asset_id,sha256,filename,duplicate FROM media_upload_operations WHERE actor_id=${actor.userId}`;
  expect(tombstones.every((row: Record<string, unknown>) => Object.values(row).every(value => value === null))).toBe(true);
  expect((await fixture.request(`/api/projects/${id}/media`, actor.client)).data.totalAll).toBe(0);
});

test("protected references block management deletion and scoped reads never expose another Project", async () => {
  const { actor, org, id } = await project("media-reference");
  const member = await fixture.signup("media-reference-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${id}/members`, actor.client, { userId: member.userId });
  const saved = await upload(id, member.client, await image("yellow"));
  const path = `/api/projects/${id}/media/${saved.data.asset.id}`;
  expect((await fixture.request(path, member.client)).data.canDelete).toBe(false);
  expect((await fixture.request(`${path}/delete`, member.client, { revision: 1 })).status).toBe(403);
  await db`UPDATE project_memberships SET role='admin' WHERE project_id=${id} AND user_id=${member.userId}`;
  expect((await fixture.request(path, member.client)).data.canDelete).toBe(true);
  const unused = await upload(id, member.client, await image("purple"));
  expect((await fixture.request(`/api/projects/${id}/media/${unused.data.asset.id}/delete`, member.client, { revision: 1 })).status).toBe(200);
  await db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    await tx`SELECT id FROM projects WHERE id=${id} FOR UPDATE`;
    const refs = await tx`SELECT gen_ulid()::text AS id`;
    await protectMediaReference(tx, id, saved.data.asset.id, "history", refs[0].id);
  });
  expect((await fixture.request(path, actor.client)).data.asset.usageCount).toBe(1);
  expect((await fixture.request(`${path}/delete`, member.client, { revision: 1 })).status).toBe(409);
  const blocked = await fixture.request(`${path}/delete`, actor.client, { revision: 1 });
  expect(blocked.status).toBe(409);
  expect(blocked.data.asset.usageCount).toBe(1);
  expect((await fixture.request(`/api/projects/${id}/media?filter=unused`, actor.client)).data.total).toBe(0);
  const other = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: "Other Media", slug: "other-media" });
  expect((await fixture.request(`/api/projects/${other.data.project.id}/media/${saved.data.asset.id}`, actor.client)).status).toBe(404);
  await db`DELETE FROM project_memberships WHERE project_id=${id} AND user_id=${member.userId}`;
  expect((await fixture.request(path, member.client)).status).toBe(404);
  const original = await fetch(`${fixture.origin}${path}/original`, { headers: { cookie: member.client.cookie } });
  expect(original.status).toBe(404);
});

test("unattached confirmed one-shot receipt adds no deletion protection and is completely stripped with its asset", async () => {
  const { actor, id } = await project("media-one-shot-cancel");
  const saved = await upload(id, actor.client, await image("orange"));
  const content = await fixture.request(`/api/projects/${id}/contents`, actor.client,
    { kind: "document", title: "Original attachment target", summary: "", operationId: crypto.randomUUID() });
  expect(content.status).toBe(201);
  const receipt = await seedStepScreenshotCaptureReceipt(db, { actorId: actor.userId, projectId: id,
    contentId: content.data.content.id, assetId: saved.data.asset.id, origin: fixture.origin });
  const path = `/api/projects/${id}/media/${saved.data.asset.id}`;
  expect((await fixture.request(path, actor.client)).data).toMatchObject({ canDelete: true, asset: { usageCount: 0 } });
  const before = (await fixture.request(`/api/projects/${id}/lifecycle`, actor.client)).data.dependencies;
  expect(before.creationOperations).toBe(3); // Upload, Content creation and independent one-shot receipt.
  expect((await fixture.request(`${path}/delete`, actor.client, { revision: 1 })).status).toBe(200);
  const rows = await db`SELECT to_jsonb(r) row FROM step_screenshot_capture_operations r WHERE actor_id=${actor.userId} AND operation_id=${receipt.operationId}`;
  expect(rows).toHaveLength(1);
  for (const [key, value] of Object.entries(rows[0].row))
    expect(value).toEqual(["id", "actor_id", "operation_id", "created_at"].includes(key) ? receipt.row[key] : null);
  expect((await fixture.request(`/api/projects/${id}/lifecycle`, actor.client)).data.dependencies.creationOperations).toBe(1);
  expect((await fixture.request(path, actor.client)).status).toBe(404);
});

test("audit rollback retains committed cleanup tracking, and successful delete queues private files", async () => {
  const { actor, id } = await project("media-rollback");
  await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
  const previous = new Set(await readdir(root));
  await db.unsafe(`CREATE FUNCTION ${fixture.schema}.reject_media_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation LIKE 'media.%' THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  await db.unsafe(`CREATE TRIGGER reject_media_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${fixture.schema}.reject_media_audit()`);
  let failed;
  try { failed = await upload(id, actor.client, await image("red")); }
  finally { await db.unsafe("DROP TRIGGER reject_media_audit ON audit_events"); }
  expect(failed!.status).toBe(503);
  expect(await db`SELECT id FROM media_assets WHERE project_id=${id}`).toHaveLength(0);
  expect(await db`SELECT id FROM media_upload_operations WHERE project_id=${id}`).toHaveLength(0);
  const orphaned = (await readdir(root)).filter(key => !previous.has(key));
  expect(orphaned).toHaveLength(2);
  for (const key of orphaned) {
    expect((await stat(`${root}/${key}`)).mode & 0o777).toBe(0o600);
    expect(await db`SELECT storage_key FROM media_file_cleanup WHERE storage_key=${key}`).toHaveLength(1);
  }
  await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
  expect((await readdir(root)).filter(key => orphaned.includes(key))).toHaveLength(0);
  const saved = await upload(id, actor.client, await image("red"), failed!.operationId);
  expect(saved.status).toBe(201);
  await db.unsafe(`CREATE TRIGGER reject_media_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${fixture.schema}.reject_media_audit()`);
  try {
    expect((await fixture.request(`/api/projects/${id}/media/${saved.data.asset.id}/delete`, actor.client, { revision: 1 })).status).toBe(503);
    expect((await fixture.request(`/api/projects/${id}/media/${saved.data.asset.id}`, actor.client)).status).toBe(200);
    expect((await fixture.request(`/api/projects/${id}/media/uploads/${saved.operationId}`, actor.client)).status).toBe(200);
  } finally { await db.unsafe("DROP TRIGGER reject_media_audit ON audit_events"); }
  expect((await fixture.request(`/api/projects/${id}/media/${saved.data.asset.id}/delete`, actor.client, { revision: 1 })).status).toBe(200);
  const queue = await db`SELECT storage_key FROM media_file_cleanup`;
  expect(queue).toHaveLength(2);
  await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
  for (const row of queue) expect((await readdir(root)).includes(row.storage_key)).toBe(false);
});

test("GC skips locked reservations, protects live bytes and retains failed unlink jobs for bounded retry", async () => {
  const { actor, id } = await project("media-gc");
  const saved = await upload(id, actor.client, await image("white"));
  const live = (await db`SELECT original_key FROM media_assets WHERE id=${saved.data.asset.id}`)[0].original_key;
  await db`INSERT INTO media_file_cleanup(storage_key) VALUES (${live})`;
  const key = newStorageKey();
  await db`INSERT INTO media_file_cleanup(storage_key) VALUES (${key})`;
  await writeMediaFile(mediaStorageConfig({ storageRoot: root }), key, Buffer.from("orphan"));
  await db.begin(async tx => {
    await tx`SELECT storage_key FROM media_file_cleanup WHERE storage_key=${key} FOR UPDATE`;
    await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
    expect((await readdir(root)).includes(key)).toBe(true);
    expect((await readdir(root)).includes(live)).toBe(true);
  });
  await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
  expect((await readdir(root)).includes(key)).toBe(false);
  await db`DELETE FROM media_file_cleanup WHERE storage_key=${live}`;
  const failed = newStorageKey();
  await mkdir(`${root}/${failed}`);
  await db`INSERT INTO media_file_cleanup(storage_key) VALUES (${failed})`;
  expect((await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }))).failed).toBe(1);
  expect((await db`SELECT attempts FROM media_file_cleanup WHERE storage_key=${failed}`)[0].attempts).toBe(1);
  await rm(`${root}/${failed}`, { recursive: true });
  expect((await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }))).removed).toBe(1);
});

test("Project lifecycle counts actual assets, excludes deleted bytes, restores and purges without operation resurrection", async () => {
  const { actor, org, id } = await project("media-lifecycle");
  const saved = await upload(id, actor.client, await image("black"));
  const keys = (await db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${saved.data.asset.id}`)[0];
  const path = `/api/projects/${id}`;
  const review = (await fixture.request(`${path}/lifecycle`, actor.client)).data;
  expect(review.dependencies.mediaAssets).toBe(1);
  expect(review.dependencies.creationOperations).toBe(1);
  const deleted = await fixture.request(`${path}/delete`, actor.client, { revision: review.project.revision, confirmationName: review.project.name, dependencies: review.dependencies });
  expect(deleted.status).toBe(200);
  expect((await fixture.request(`${path}/media`, actor.client)).status).toBe(404);
  expect((await fetch(`${fixture.origin}${path}/media/${saved.data.asset.id}/original`, { headers: { cookie: actor.client.cookie } })).status).toBe(404);
  expect((await fixture.request(`${path}/restore`, actor.client, { revision: deleted.data.project.revision })).status).toBe(200);
  expect((await fixture.request(`${path}/media/${saved.data.asset.id}`, actor.client)).status).toBe(200);
  const fresh = (await fixture.request(`${path}/lifecycle`, actor.client)).data;
  await fixture.request(`${path}/delete`, actor.client, { revision: fresh.project.revision, confirmationName: fresh.project.name, dependencies: fresh.dependencies });
  await db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${id}`;
  expect((await purgeExpiredProjects(db)).purged).toBe(1);
  expect(await db`SELECT id FROM media_assets WHERE project_id=${id}`).toHaveLength(0);
  expect(await db`SELECT storage_key FROM media_file_cleanup WHERE storage_key IN (${keys.original_key},${keys.thumbnail_key})`).toHaveLength(2);
  const replacement = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: "Replacement", slug: "replacement" });
  expect((await upload(replacement.data.project.id, actor.client, await image("black"), saved.operationId)).status).toBe(410);
  expect((await fixture.request(`/api/projects/${replacement.data.project.id}/media`, actor.client)).data.totalAll).toBe(0);
  await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
  expect((await readdir(root)).includes(keys.original_key)).toBe(false);
  expect((await readdir(root)).includes(keys.thumbnail_key)).toBe(false);
});
afterAll(async () => { await fixture?.teardown(); if (root) await rm(root, { recursive: true, force: true }); });
async function image(color: string | { r: number; g: number; b: number } = "purple") {
  return await sharp({ create: { width: 20, height: 12, channels: 4, background: color } }).png().toBuffer();
}
async function project(label: string) {
  const actor = await fixture.signup(`${label}-actor`);
  const org = await fixture.organization(actor.client, `${label}-team`);
  const created = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  expect(created.status).toBe(201);
  return { actor, org, id: created.data.project.id as string };
}
async function upload(id: string, client: Client, bytes: Uint8Array, operationId = crypto.randomUUID(), filename = "image.png", mime = "image/png") {
  const response = await fetch(`${fixture.origin}/api/projects/${id}/media/uploads/${operationId}?filename=${encodeURIComponent(filename)}`, {
    method: "POST", headers: { cookie: client.cookie, origin: fixture.origin, "Content-Type": mime }, body: Buffer.from(bytes),
  });
  return { status: response.status, data: await response.json(), operationId };
}

test("Project Media uploads retain exact bytes and expose protected bounded previews", async () => {
  const { actor, org, id } = await project("media-contract");
  const member = await fixture.signup("media-contract-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${id}/members`, actor.client, { userId: member.userId })).status).toBe(200);
  const list = await fixture.request(`/api/projects/${id}/media`, member.client);
  expect(list.status).toBe(200);
  expect(list.data.totalAll).toBe(0);
  expect(list.data.maxFileBytes).toBe(2048);
  const bytes = await image();
  const saved = await upload(id, member.client, bytes);
  expect(saved.status).toBe(201);
  expect(saved.data.duplicate).toBe(false);
  expect(saved.data.asset).toMatchObject({ projectId: id, filename: "image.png", mimeType: "image/png", width: 20, height: 12, byteSize: bytes.byteLength, sourceType: "upload", revision: 1, usageCount: 0 });
  const original = await fetch(`${fixture.origin}/api/projects/${id}/media/${saved.data.asset.id}/original?download=1`, { headers: { cookie: member.client.cookie } });
  expect(original.status).toBe(200);
  expect(original.headers.get("Cache-Control")).toBe("no-store");
  expect(original.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(Buffer.from(await original.arrayBuffer())).toEqual(bytes);
  const preview = await fetch(`${fixture.origin}/api/projects/${id}/media/${saved.data.asset.id}/thumbnail`, { headers: { cookie: member.client.cookie } });
  expect(preview.status).toBe(200);
  const decoded = await sharp(Buffer.from(await preview.arrayBuffer())).metadata();
  expect(decoded.format).toBe("webp");
  expect(decoded.width).toBeLessThanOrEqual(480);
  expect(decoded.height).toBeLessThanOrEqual(360);
});

test("upload recovery across actor sessions waits for a request still consuming its image body", async () => {
  const { actor, id } = await project("media-stream-recovery");
  const second = { cookie: "" };
  expect((await fixture.request("/api/auth/signin", second, { email: "media-stream-recovery-actor@example.test", password: "test-password-123" })).status).toBe(200);
  const bytes = await image("orange");
  const operationId = crypto.randomUUID();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; value.enqueue(bytes.subarray(0, 16)); } });
  const pending = fetch(`${fixture.origin}/api/projects/${id}/media/uploads/${operationId}?filename=stream.png`, {
    method: "POST", headers: { cookie: actor.client.cookie, origin: fixture.origin, "Content-Type": "image/png" }, body,
  });
  await Bun.sleep(100);
  let resolved = false;
  const status = fixture.request(`/api/projects/${id}/media/uploads/${operationId}`, second).then(result => { resolved = true; return result; });
  await Bun.sleep(100);
  const premature = resolved;
  controller.enqueue(bytes.subarray(16)); controller.close();
  expect((await pending).status).toBe(201);
  const result = await status;
  expect(premature).toBe(false);
  expect(result.status).toBe(200);
  expect(result.data.asset.filename).toBe("stream.png");
});

test("startup verification performs a durable private write and leaves no untracked probe", async () => {
  const before = new Set(await readdir(root));
  const queued = await db`SELECT storage_key FROM media_file_cleanup`;
  await verifyMediaStorage(db, mediaStorageConfig({ storageRoot: root }));
  expect(new Set(await readdir(root))).toEqual(before);
  expect(await db`SELECT storage_key FROM media_file_cleanup`).toEqual(queued);
  const publicRoot = await mkdtemp("/tmp/ossie-media-permissions-");
  try {
    const { chmod } = await import("node:fs/promises");
    await chmod(publicRoot, 0o755);
    await expect(verifyMediaStorage(db, mediaStorageConfig({ storageRoot: publicRoot }))).rejects.toThrow("private directory");
  } finally { await rm(publicRoot, { recursive: true, force: true }); }
});

test("media collections fetch only the requested page and search filename/title literally", async () => {
  const { actor, id } = await project("media-pages");
  for (let index = 0; index < 26; index++) {
    const bytes = await image({ r: index * 8, g: 30, b: 100 });
    expect((await upload(id, actor.client, bytes, crypto.randomUUID(), `file-${String(index).padStart(2, "0")}${index === 7 ? "%" : ""}.png`)).status).toBe(201);
  }
  const second = await fixture.request(`/api/projects/${id}/media?sort=name&page=2&pageSize=25`, actor.client);
  expect(second.status).toBe(200);
  expect(second.data).toMatchObject({ total: 26, totalAll: 26, page: 2, pageSize: 25 });
  expect(second.data.items).toHaveLength(1);
  expect(second.data.items[0].filename).toBe("file-25.png");
  const literal = await fixture.request(`/api/projects/${id}/media?q=%25&page=9`, actor.client);
  expect(literal.data).toMatchObject({ total: 1, totalAll: 26, page: 1 });
  expect(literal.data.items[0].filename).toBe("file-07%.png");
  expect((await fixture.request(`/api/projects/${id}/media?filter=screenshots`, actor.client)).data.total).toBe(0);
  expect((await fixture.request(`/api/projects/${id}/media?pageSize=24`, actor.client)).status).toBe(422);
});

test("cleanup winning a staged reservation race never permits untracked writes", async () => {
  const { actor, id } = await project("media-reservation-race");
  await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
  const files = new Set(await readdir(root));
  const bytes = await image("navy");
  const operationId = crypto.randomUUID();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; value.enqueue(bytes.subarray(0, 16)); } });
  const pending = fetch(`${fixture.origin}/api/projects/${id}/media/uploads/${operationId}?filename=race.png`, {
    method: "POST", headers: { cookie: actor.client.cookie, origin: fixture.origin, "Content-Type": "image/png" }, body,
  });
  await Bun.sleep(100);
  expect((await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }))).removed).toBe(2);
  controller.enqueue(bytes.subarray(16)); controller.close();
  expect((await pending).status).toBe(503);
  expect(new Set(await readdir(root))).toEqual(files);
  expect((await fixture.request(`/api/projects/${id}/media/uploads/${operationId}`, actor.client)).data.asset).toBeNull();
  expect((await upload(id, actor.client, bytes, operationId, "race.png")).status).toBe(201);
});

test("upload freshly rejects Project membership removed while body decoding is pending", async () => {
  const { actor, org, id } = await project("media-revoke-upload");
  const member = await fixture.signup("media-revoke-upload-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${id}/members`, actor.client, { userId: member.userId });
  const bytes = await image("teal");
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; value.enqueue(bytes.subarray(0, 16)); } });
  const pending = fetch(`${fixture.origin}/api/projects/${id}/media/uploads/${crypto.randomUUID()}?filename=revoke.png`, {
    method: "POST", headers: { cookie: member.client.cookie, origin: fixture.origin, "Content-Type": "image/png" }, body,
  });
  await Bun.sleep(100);
  expect((await fixture.request(`/api/projects/${id}/members/${member.userId}/remove`, actor.client, {})).status).toBe(200);
  controller.enqueue(bytes.subarray(16)); controller.close();
  expect((await pending).status).toBe(404);
  expect(await db`SELECT id FROM media_assets WHERE project_id=${id}`).toHaveLength(0);
  expect(await db`SELECT id FROM audit_events WHERE project_id=${id} AND operation='media.uploaded'`).toHaveLength(0);
});

test("operation and metadata lock waits recheck expired sessions before private reads or writes", async () => {
  for (const action of ["upload", "status", "metadata"] as const) {
    const { actor, id } = await project(`media-expiry-${action}`);
    const saved = await upload(id, actor.client, await image("brown"));
    const operationId = action === "upload" ? crypto.randomUUID() : saved.operationId;
    await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE user_id=${actor.userId}`;
    let response!: Promise<{ status: number }>;
    await db.begin(async tx => {
      if (action === "metadata") await tx`SELECT id FROM media_assets WHERE id=${saved.data.asset.id} FOR UPDATE`;
      else await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${actor.userId}:media:${operationId}`},0))`;
      response = action === "upload" ? upload(id, actor.client, await image("black"), operationId)
        : action === "status" ? fixture.request(`/api/projects/${id}/media/uploads/${operationId}`, actor.client)
        : fixture.request(`/api/projects/${id}/media/${saved.data.asset.id}/metadata`, actor.client, { revision: 1, title: "Expired change", altText: "" });
      await Bun.sleep(300);
    });
    expect((await response).status).toBe(401);
    expect((await db`SELECT revision FROM media_assets WHERE id=${saved.data.asset.id}`)[0].revision).toBe(1);
    expect(await db`SELECT id FROM audit_events WHERE project_id=${id} AND operation LIKE 'media.%'`).toHaveLength(1);
  }
});
