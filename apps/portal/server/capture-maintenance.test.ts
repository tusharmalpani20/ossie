import { afterAll, beforeAll, expect, test } from "bun:test";
import type { SQL } from "bun";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import sharp from "sharp";
import { createHttpFixture } from "./http-test-fixture";
import { cleanupExpiredCaptures } from "./capture-maintenance";
import { protectMediaReference } from "./media-assets";
import { cleanupMediaFiles, mediaStorageConfig } from "./media-storage";
import { purgeExpiredProjects } from "./project-maintenance";
import { seedStepScreenshotCaptureReceipt } from "./step-screenshot-capture-lifecycle-test-fixture";

let fixture: ReturnType<typeof createHttpFixture>;
let db: SQL;
let root: string;
beforeAll(async () => {
  root = await mkdtemp("/tmp/ossie-capture-retention-");
  fixture = createHttpFixture({ storageRoot: root, maxFileBytes: 2048 });
  await fixture.setup();
  db = fixture.db;
});
afterAll(async () => {
  await fixture?.teardown();
  if (root) await rm(root, { recursive: true, force: true });
});

async function extension(path: string, credential: string, body?: object) {
  const response = await fetch(`${fixture.origin}/api/extension${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${credential}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json() };
}
async function setup(label: string) {
  const actor = await fixture.signup(label);
  const org = await fixture.organization(actor.client, `${label}-org`);
  const projectOperation = crypto.randomUUID();
  const created = await fixture.request(
    `/api/organizations/${org}/projects`,
    actor.client,
    { name: label, slug: label, operationId: projectOperation },
  );
  expect(created.status).toBe(201);
  const credential = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const code = randomBytes(32).toString("base64url");
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance
    .id;
  expect(
    (
      await fixture.request("/api/extension/authorizations", actor.client, {
        instanceId,
        operationId: crypto.randomUUID(),
        code,
        codeChallenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
        credentialDigest: createHash("sha256").update(credential).digest("hex"),
      })
    ).status,
  ).toBe(201);
  expect(
    (
      await extension("/session/exchange", credential, {
        instanceId,
        code,
        codeVerifier: verifier,
        credential,
      })
    ).status,
  ).toBe(201);
  return {
    actor,
    org,
    projectId: created.data.project.id as string,
    projectOperation,
    credential,
  };
}
type Scope = Awaited<ReturnType<typeof setup>>;
async function start(scope: Scope) {
  const operationId = crypto.randomUUID();
  const result = await extension(
    `/projects/${scope.projectId}/capture-sessions`,
    scope.credential,
    { operationId, kind: "document" },
  );
  expect(result.status).toBe(201);
  return {
    id: result.data.captureSession.id as string,
    operationId,
    session: result.data.captureSession,
  };
}
async function image(color: string) {
  return sharp({
    create: { width: 20, height: 12, channels: 4, background: color },
  })
    .png()
    .toBuffer();
}
type Captured = {
  asset: { id: string; revision: number; sourceType: "upload" | "capture" };
  action: { id: string };
  operationId: string;
};
async function capture(
  scope: Scope,
  sessionId: string,
  bytes: Buffer,
): Promise<Captured> {
  const operationId = crypto.randomUUID();
  const metadata = {
    instruction: "Open the synthetic retention button",
    pageTitle: "Private synthetic retention page",
    sourceUrl:
      "https://example.test/private-test-page?secret=synthetic#fragment",
    viewport: { width: 800, height: 600 },
    click: { x: 0.25, y: 0.75 },
    target: { tag: "button", role: "button" },
    capturedAt: new Date().toISOString(),
  };
  const body = new FormData();
  body.set("metadata", JSON.stringify(metadata));
  body.set(
    "screenshot",
    new File([new Uint8Array(bytes)], "capture.png", { type: "image/png" }),
  );
  const response = await fetch(
    `${fixture.origin}/api/extension/capture-sessions/${sessionId}/actions/${operationId}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${scope.credential}` },
      body,
    },
  );
  expect(response.status).toBe(201);
  return { ...(await response.json()), operationId };
}
async function upload(
  scope: Scope,
  bytes: Buffer,
  operationId = crypto.randomUUID(),
) {
  const response = await fetch(
    `${fixture.origin}/api/projects/${scope.projectId}/media/uploads/${operationId}?filename=manual-original.png`,
    {
      method: "POST",
      headers: {
        cookie: scope.actor.client.cookie,
        origin: fixture.origin,
        "Content-Type": "image/png",
      },
      body: new Uint8Array(bytes),
    },
  );
  return { status: response.status, data: await response.json(), operationId };
}
async function expire(sessionId: string) {
  await db`UPDATE capture_sessions SET started_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${sessionId}`;
}
type AssetFiles = { id: string; original_key: string; thumbnail_key: string };
async function assetKeys(projectId: string): Promise<AssetFiles[]> {
  return await db`SELECT id::text,original_key,thumbnail_key FROM media_assets WHERE project_id=${projectId}`;
}
async function assertFiles(
  keys: { original_key: string; thumbnail_key: string }[],
  present: boolean,
) {
  for (const row of keys)
    for (const key of [row.original_key, row.thumbnail_key]) {
      if (present) expect(await readFile(`${root}/${key}`)).not.toHaveLength(0);
      else expect(await Bun.file(`${root}/${key}`).exists()).toBe(false);
    }
}
async function drainFiles() {
  for (let batch = 0; batch < 10; batch++) {
    const pending = await db`SELECT storage_key FROM media_file_cleanup`;
    if (!pending.length) return;
    const result = await cleanupMediaFiles(
      db,
      mediaStorageConfig({ storageRoot: root }),
    );
    expect(result.failed).toBe(0);
  }
  throw new Error("The isolated file cleanup queue did not drain.");
}
async function expectTombstones(
  actorId: string,
  createCount: number,
  actionCount: number,
) {
  const starts =
    await db`SELECT project_id,session_id,proposal_digest FROM capture_create_operations WHERE actor_id=${actorId}`;
  const actions =
    await db`SELECT project_id,session_id,action_id,proposal_digest FROM capture_action_operations WHERE actor_id=${actorId}`;
  expect(starts).toHaveLength(createCount);
  expect(actions).toHaveLength(actionCount);
  for (const row of [...starts, ...actions])
    expect(Object.values(row).every((value) => value === null)).toBe(true);
}

// Covers both the 30-day eligibility boundary and a crash/retry-sized second batch.
test("30-day retention removes unprotected captures in bounded passes without resurrecting old operations", async () => {
  const scope = await setup("retention-batches");
  const session = await start(scope);
  expect(
    new Date(session.session.recoveryDeadline).valueOf() -
      new Date(session.session.startedAt).valueOf(),
  ).toBe(30 * 24 * 60 * 60 * 1000);
  const operations: string[] = [];
  for (let index = 0; index < 26; index++) {
    const saved = await capture(
      scope,
      session.id,
      await image(`rgb(${index * 7},100,150)`),
    );
    operations.push(saved.operationId);
  }
  const keys = await assetKeys(scope.projectId);
  expect(keys).toHaveLength(26);
  await assertFiles(keys, true);
  await db`UPDATE capture_sessions SET started_at=clock_timestamp()-interval '29 days',recovery_deadline=clock_timestamp()+interval '1 day' WHERE id=${session.id}`;
  expect(await cleanupExpiredCaptures(db)).toEqual({
    expired: 0,
    removedAssets: 0,
    failed: 0,
  });
  expect(
    (
      await fixture.request(
        `/api/projects/${scope.projectId}/media`,
        scope.actor.client,
      )
    ).data.totalAll,
  ).toBe(26);

  await expire(session.id);
  expect(await cleanupExpiredCaptures(db)).toEqual({
    expired: 1,
    removedAssets: 25,
    failed: 0,
  });
  expect(
    (
      await fixture.request(
        `/api/projects/${scope.projectId}/media`,
        scope.actor.client,
      )
    ).data.totalAll,
  ).toBe(1);
  expect(
    (
      await extension(
        `/capture-sessions/${session.id}/actions`,
        scope.credential,
      )
    ).status,
  ).toBe(410);
  await expectTombstones(scope.actor.userId, 1, 26);
  const remaining =
    await db`SELECT instruction,page_title,source_url,target_tag,target_role FROM capture_actions WHERE session_id=${session.id}`;
  expect(remaining.length).toBeGreaterThan(0);
  for (const row of remaining)
    expect(row).toMatchObject({
      instruction: "Expired capture",
      page_title: "",
      source_url: null,
      target_tag: "other",
      target_role: null,
    });

  expect(await cleanupExpiredCaptures(db)).toEqual({
    expired: 0,
    removedAssets: 1,
    failed: 0,
  });
  expect(
    await db`SELECT id FROM capture_sessions WHERE id=${session.id}`,
  ).toHaveLength(0);
  expect(
    await db`SELECT id FROM capture_actions WHERE session_id=${session.id}`,
  ).toHaveLength(0);
  expect(
    (
      await fixture.request(
        `/api/projects/${scope.projectId}/media`,
        scope.actor.client,
      )
    ).data.totalAll,
  ).toBe(0);
  expect(
    (
      await extension(
        `/projects/${scope.projectId}/capture-operations/${session.operationId}`,
        scope.credential,
      )
    ).status,
  ).toBe(410);
  expect(
    (
      await extension(
        `/projects/${scope.projectId}/capture-sessions`,
        scope.credential,
        { operationId: session.operationId, kind: "document" },
      )
    ).status,
  ).toBe(410);
  expect(
    (
      await extension(
        `/capture-sessions/${session.id}/actions/${operations[0]}`,
        scope.credential,
      )
    ).status,
  ).toBe(410);
  await drainFiles();
  await assertFiles(keys, false);
});

test("independent confirmed one-shot reuse survives workflow expiry but Cancel never protects explicit deletion", async () => {
  const scope = await setup("retention-one-shot-reuse"), session = await start(scope);
  const bytes = await image("orange"), captured = await capture(scope, session.id, bytes);
  const created = await fixture.request(`/api/projects/${scope.projectId}/contents`, scope.actor.client,
    { kind: "document", title: "Original one-shot target", summary: "", operationId: crypto.randomUUID() });
  expect(created.status).toBe(201);
  // Lifecycle-only setup of an already confirmed independent SHA reuse. No
  // simulated upload success or current target admission is asserted here.
  const receipt = await seedStepScreenshotCaptureReceipt(db, { actorId: scope.actor.userId, projectId: scope.projectId,
    contentId: created.data.content.id, assetId: captured.asset.id, origin: fixture.origin });
  const keys = await assetKeys(scope.projectId);
  const assetBefore = await db`SELECT to_jsonb(a) row FROM media_assets a WHERE id=${captured.asset.id}`;
  await expire(session.id);
  expect(await cleanupExpiredCaptures(db)).toEqual({ expired: 1, removedAssets: 0, failed: 0 });
  expect(await db`SELECT to_jsonb(a) row FROM media_assets a WHERE id=${captured.asset.id}`).toEqual(assetBefore);
  expect(await db`SELECT id FROM capture_sessions WHERE id=${session.id}`).toHaveLength(0);
  expect(await db`SELECT 1 FROM media_references WHERE asset_id=${captured.asset.id}`).toHaveLength(0);
  const current = await db`SELECT to_jsonb(r) row FROM step_screenshot_capture_operations r WHERE operation_id=${receipt.operationId} AND actor_id=${scope.actor.userId}`;
  expect(current).toHaveLength(1); expect(current[0].row).toEqual(receipt.row);
  expect(await readFile(`${root}/${keys[0]!.original_key}`)).toEqual(bytes);
  await assertFiles(keys, true);
  const path = `/api/projects/${scope.projectId}/media/${captured.asset.id}`;
  expect((await fixture.request(path, scope.actor.client)).data).toMatchObject({ canDelete: true, asset: { usageCount: 0 } });
  expect((await fixture.request(`${path}/delete`, scope.actor.client, { revision: captured.asset.revision })).status).toBe(200);
  const stripped = await db`SELECT to_jsonb(r) row FROM step_screenshot_capture_operations r WHERE operation_id=${receipt.operationId} AND actor_id=${scope.actor.userId}`;
  expect(stripped).toHaveLength(1);
  for (const [key, value] of Object.entries(stripped[0].row))
    expect(value).toEqual(["id", "actor_id", "operation_id", "created_at"].includes(key) ? receipt.row[key] : null);
  const operationPath = `/projects/${scope.projectId}/step-screenshot-capture-operations/${receipt.operationId}`;
  expect((await extension(operationPath, scope.credential)).status).toBe(410);
  const replay = new FormData();
  replay.set("metadata", JSON.stringify({ target: { contentId: receipt.row.content_id, generation: receipt.row.generation,
    stepId: receipt.row.step_id, baselineDigest: receipt.row.baseline_digest, causalSequence: String(receipt.row.causal_sequence) } }));
  replay.set("screenshot", new File([new Uint8Array(bytes)], "capture.png", { type: "image/png" }));
  const late = await fetch(`${fixture.origin}/api/extension${operationPath}`, { method: "POST",
    headers: { Authorization: `Bearer ${scope.credential}` }, body: replay });
  expect(late.status).toBe(410);
  expect(await db`SELECT id FROM media_assets WHERE project_id=${scope.projectId}`).toHaveLength(0);
  await drainFiles(); await assertFiles(keys, false);
});

// Future content models are absent: exercise their actual server-only protection
// ledger, rather than pretending this fixture created Documents or Publications.
test("retention preserves manual reuse and every remaining authorized protection kind", async () => {
  const scope = await setup("retention-protection");
  const old = await start(scope);
  const colors = ["purple", "blue", "green", "yellow", "red", "cyan"];
  const bytes = await Promise.all(colors.map(image));
  const manualFirst = await upload(scope, bytes[0]!);
  expect(manualFirst.status).toBe(201);
  const saved: Captured[] = [];
  for (const content of bytes)
    saved.push(await capture(scope, old.id, content));
  expect(saved[0].asset.id).toBe(manualFirst.data.asset.id);
  expect(saved[0].asset.sourceType).toBe("upload");
  const manualLater = await upload(scope, bytes[1]!);
  expect(manualLater.status).toBe(200);
  expect(manualLater.data.asset.id).toBe(saved[1].asset.id);
  const live = await start(scope);
  expect((await capture(scope, live.id, bytes[2]!)).asset.id).toBe(
    saved[2].asset.id,
  );
  await db.begin(async (tx) => {
    await tx`SELECT id FROM organizations WHERE id=${scope.org} FOR UPDATE`;
    await tx`SELECT id FROM projects WHERE id=${scope.projectId} FOR UPDATE`;
    for (const [index, kind] of ["draft", "history", "publication"].entries()) {
      const reference = await tx`SELECT gen_ulid()::text AS id`;
      await protectMediaReference(
        tx,
        scope.projectId,
        saved[index + 3].asset.id,
        kind as "draft" | "history" | "publication",
        reference[0].id,
      );
    }
  });
  const keys = await assetKeys(scope.projectId);
  await expire(old.id);
  expect(await cleanupExpiredCaptures(db)).toEqual({
    expired: 1,
    removedAssets: 0,
    failed: 0,
  });
  expect(
    await db`SELECT id FROM capture_sessions WHERE id=${old.id}`,
  ).toHaveLength(0);
  const listed = await fixture.request(
    `/api/projects/${scope.projectId}/media?filter=screenshots`,
    scope.actor.client,
  );
  expect(listed.data.total).toBe(6);
  expect(
    listed.data.items.map((asset: { id: string }) => asset.id).sort(),
  ).toEqual(saved.map((value) => value.asset.id).sort());
  for (const [index, value] of saved.entries()) {
    const response = await fetch(
      `${fixture.origin}/api/projects/${scope.projectId}/media/${value.asset.id}/original`,
      { headers: { cookie: scope.actor.client.cookie } },
    );
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes[index]!);
    const detail = await fixture.request(
      `/api/projects/${scope.projectId}/media/${value.asset.id}`,
      scope.actor.client,
    );
    expect(detail.data.asset.usageCount).toBe(index < 2 ? 0 : 1);
  }
  await drainFiles();
  await assertFiles(keys, true);
  // Once the other capture also expires, only its otherwise-unprotected image goes.
  await expire(live.id);
  expect(await cleanupExpiredCaptures(db)).toEqual({
    expired: 1,
    removedAssets: 1,
    failed: 0,
  });
  expect(
    (
      await fixture.request(
        `/api/projects/${scope.projectId}/media`,
        scope.actor.client,
      )
    ).data.totalAll,
  ).toBe(5);
  await drainFiles();
  await assertFiles(
    keys.filter((row) => row.id !== saved[2].asset.id),
    true,
  );
  await assertFiles(
    keys.filter((row) => row.id === saved[2].asset.id),
    false,
  );
});

test("discard releases temporary protection, while Library deletion detaches the event and leaves a gone receipt", async () => {
  const scope = await setup("retention-discard");
  const session = await start(scope);
  const saved = await capture(scope, session.id, await image("orange"));
  const keys = await assetKeys(scope.projectId);
  const assetPath = `/api/projects/${scope.projectId}/media/${saved.asset.id}`;
  expect(
    (
      await fixture.request(`${assetPath}/delete`, scope.actor.client, {
        revision: saved.asset.revision,
      })
    ).status,
  ).toBe(409);
  const current = await extension(
    `/capture-sessions/${session.id}`,
    scope.credential,
  );
  const discarded = await extension(
    `/capture-sessions/${session.id}/discard`,
    scope.credential,
    { revision: current.data.captureSession.revision },
  );
  expect(discarded.status).toBe(200);
  expect(discarded.data.captureSession).toMatchObject({
    state: "discarded",
    confirmedCount: 1,
  });
  expect(
    (await fixture.request(assetPath, scope.actor.client)).data.asset
      .usageCount,
  ).toBe(0);
  expect(
    (
      await fixture.request(`${assetPath}/delete`, scope.actor.client, {
        revision: saved.asset.revision,
      })
    ).status,
  ).toBe(200);
  expect((await fixture.request(assetPath, scope.actor.client)).status).toBe(
    404,
  );
  const events = await extension(
    `/capture-sessions/${session.id}/actions`,
    scope.credential,
  );
  expect(events.status).toBe(200);
  expect(events.data.items).toHaveLength(1);
  expect(events.data.items[0]).toMatchObject({
    id: saved.action.id,
    assetId: null,
    instruction: "Open the synthetic retention button",
  });
  expect(
    (
      await extension(
        `/capture-sessions/${session.id}/actions/${saved.operationId}`,
        scope.credential,
      )
    ).status,
  ).toBe(410);
  const tombstone =
    await db`SELECT project_id,session_id,action_id,proposal_digest FROM capture_action_operations WHERE actor_id=${scope.actor.userId} AND operation_id=${saved.operationId}`;
  expect(Object.values(tombstone[0]).every((value) => value === null)).toBe(
    true,
  );
  await drainFiles();
  await assertFiles(keys, false);
});

test("Project purge removes capture/media references in FK-safe order and retains only stripped operation tombstones", async () => {
  const scope = await setup("retention-project-purge");
  const session = await start(scope);
  const saved = await capture(scope, session.id, await image("pink"));
  const manual = await upload(scope, await image("white"));
  expect(manual.status).toBe(201);
  await db.begin(async (tx) => {
    await tx`SELECT id FROM organizations WHERE id=${scope.org} FOR UPDATE`;
    await tx`SELECT id FROM projects WHERE id=${scope.projectId} FOR UPDATE`;
    const reference = await tx`SELECT gen_ulid()::text AS id`;
    await protectMediaReference(
      tx,
      scope.projectId,
      saved.asset.id,
      "history",
      reference[0].id,
    );
  });
  const keys = await assetKeys(scope.projectId);
  const review = await fixture.request(
    `/api/projects/${scope.projectId}/lifecycle`,
    scope.actor.client,
  );
  expect(review.data.dependencies.captureSessions).toBe(1);
  expect(
    (
      await fixture.request(
        `/api/projects/${scope.projectId}/delete`,
        scope.actor.client,
        {
          revision: review.data.project.revision,
          confirmationName: review.data.project.name,
          dependencies: review.data.dependencies,
        },
      )
    ).status,
  ).toBe(200);
  await db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${scope.projectId}`;
  expect(await purgeExpiredProjects(db)).toEqual({ purged: 1, failed: 0 });
  for (const table of [
    "capture_actions",
    "capture_sessions",
    "media_references",
    "media_assets",
    "audit_events",
    "project_memberships",
  ]) {
    expect(
      await db.unsafe(`SELECT 1 FROM ${table} WHERE project_id=$1::ulid`, [
        scope.projectId,
      ]),
    ).toHaveLength(0);
  }
  expect(
    await db`SELECT id FROM projects WHERE id=${scope.projectId}`,
  ).toHaveLength(0);
  await expectTombstones(scope.actor.userId, 1, 1);
  const mediaTombstone =
    await db`SELECT project_id,asset_id,sha256,filename,duplicate FROM media_upload_operations WHERE actor_id=${scope.actor.userId} AND operation_id=${manual.operationId}`;
  expect(
    Object.values(mediaTombstone[0]).every((value) => value === null),
  ).toBe(true);
  const projectTombstone =
    await db`SELECT project_id,proposal FROM project_create_operations WHERE actor_id=${scope.actor.userId} AND operation_id=${scope.projectOperation}`;
  expect(projectTombstone[0]).toMatchObject({
    project_id: null,
    proposal: null,
  });
  expect(
    (
      await fixture.request(
        `/api/projects/${scope.projectId}`,
        scope.actor.client,
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await extension(
        `/capture-sessions/${session.id}/actions/${saved.operationId}`,
        scope.credential,
      )
    ).status,
  ).toBe(410);
  const replacement = await fixture.request(
    `/api/organizations/${scope.org}/projects`,
    scope.actor.client,
    { name: "Replacement Project", slug: "replacement-project" },
  );
  expect(replacement.status).toBe(201);
  expect(
    (
      await extension(
        `/projects/${replacement.data.project.id}/capture-sessions`,
        scope.credential,
        { operationId: session.operationId, kind: "document" },
      )
    ).status,
  ).toBe(410);
  await drainFiles();
  await assertFiles(keys, false);
});
