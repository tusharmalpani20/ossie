import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import {
  buildCaptureDraft,
  createId,
  decodeDraft,
  editDraftLabel,
  createDemoGuide,
  removeDemoGuide,
  demoGuidePlacement,
  demoGuideRecords,
  type DemoDraft,
} from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createContent, purgeProjectContents } from "./content-store";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { newStorageKey, writeMediaFile } from "./media-storage";
import { commitCollaborationUpdate } from "./collaboration-store";
import { commitDemoScreenReplacementOperation } from "./demo-screen-replacements";
import type { Session } from "./core";
const fixture = createHttpFixture();
let storageRoot: string,
  service: Awaited<ReturnType<typeof createCollaboration>>,
  server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  await fixture.setup();
  storageRoot = await mkdtemp(join(tmpdir(), "ossie-replacement-069-"));
  service = await createCollaboration(fixture.db, fixture.origin, {
    storageRoot,
  });
  const api = createApi(fixture.db, fixture.origin, { storageRoot }, service);
  server = Bun.serve({
    port: 0,
    websocket: service.adapter.websocket,
    fetch(req, s) {
      return req.headers.get("upgrade") ? service.adapter.handleUpgrade(req, s) : api(req);
    },
  });
});
afterAll(async () => {
  await service?.close();
  server?.stop(true);
  await fixture.teardown();
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
});
async function wait(check: () => boolean) {
  const until = Date.now() + 5000;
  while (!check()) {
    if (Date.now() > until) throw Error("Provider sync timeout");
    await Bun.sleep(10);
  }
}
function connect(client: Client, id: string) {
  const Socket = WebSocket as unknown as new (
    url: string,
    options: { headers: Record<string, string> },
  ) => WebSocket;
  class AuthSocket extends Socket {
    constructor(url: string) {
      super(url, {
        headers: { cookie: client.cookie, origin: fixture.origin },
      });
    }
  }
  const websocket = new HocuspocusProviderWebsocket({
    url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/1`,
    WebSocketPolyfill: AuthSocket,
    maxAttempts: 1,
  });
  const doc = new Y.Doc(),
    provider = new HocuspocusProvider({
      websocketProvider: websocket,
      name: `draft:${id}:1`,
      document: doc,
      token: "",
      flushDelay: false,
    });
  provider.attach();
  return {
    doc,
    async ready() {
      await wait(() => provider.isSynced && !provider.hasUnsyncedChanges);
    },
    async close() {
      provider.destroy();
      websocket.destroy();
      doc.destroy();
      await Bun.sleep(20);
    },
  };
}
async function request(
  id: string,
  op: string,
  client: Client,
  body?: object,
  family = "demo-screen-replacement",
) {
  const response = await fetch(
    `${server.url.origin}/api/contents/${id}/${family}-operations/${op}${body ? "" : "?generation=1"}`,
    {
      method: body ? "POST" : "GET",
      headers: {
        cookie: client.cookie,
        ...(body ? { origin: fixture.origin, "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
  );
  return { status: response.status, data: await response.json() };
}
const sha = (v: string | Uint8Array) => createHash("sha256").update(v).digest("hex");
async function setup(label: string) {
  const actor = await fixture.signup(label),
    org = await fixture.organization(actor.client, label);
  const projectId = (
    await fixture.request(`/api/organizations/${org}/projects`, actor.client, {
      name: label,
      slug: label,
    })
  ).data.project.id as string;
  const auth = (
    await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`
  )[0] as Session;
  const bytes = await sharp({
      create: { width: 9, height: 7, channels: 4, background: "#834bca" },
    })
      .png()
      .toBuffer(),
    key = newStorageKey(),
    assetId = createId();
  await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${projectId},${actor.userId},'current-landscape.png','Original',${sha(bytes)},'image/png',${bytes.length},9,7,${key},${newStorageKey()})`;
  const bootstrap = buildCaptureDraft("demo", "Replacement Demo", "", [
    {
      assetId,
      width: 9,
      height: 7,
      instruction: "Source Screen",
      altText: "Original image",
      sourceUrl: null,
      click: { x: 0.2, y: 0.8 },
    },
  ]);
  const doc = new Y.Doc();
  Y.applyUpdate(doc, bootstrap.state);
  const value = decodeDraft(bootstrap.state) as DemoDraft,
    sourceId = value.chapters[0]!.screens[0]!.id,
    guideId = value.chapters[0]!.screens[0]!.overlays[0]!.id;
  const guide = (doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).get(guideId)!;
  editDraftLabel(doc, { type: "screen", id: sourceId, field: "title" }, "  Source Ω  ", {});
  editDraftLabel(doc, { type: "guide", id: guideId, field: "accessibleText" }, "  Accessible Ω  ", {});
  (guide.get("body") as Y.Text).insert(0, "  Body Ω\nSecond line  ");
  guide.set("bubblePlacement", "left");
  guide.set("pointerVisible", false);
  const destination = guide.get("destination") as Y.Map<unknown>;
  destination.set("type", "screen");
  destination.set("screenId", sourceId);
  const managedId = createId(),
    hiddenId = createId();
  const guideInput = {
    title: "Managed target",
    accessibleText: "Managed accessible",
    point: { x: 0.6, y: 0.4 },
    destination: { type: "finish" as const },
  };
  createDemoGuide(
    doc,
    managedId,
    guideInput,
    { screenId: sourceId, previousGuideId: guideId, nextGuideId: null },
    {},
  );
  createDemoGuide(
    doc,
    hiddenId,
    { ...guideInput, title: "Independently hidden" },
    { screenId: sourceId, previousGuideId: managedId, nextGuideId: null },
    {},
  );
  removeDemoGuide(
    doc,
    hiddenId,
    demoGuidePlacement(decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft, hiddenId),
    {},
  );
  bootstrap.state = Y.encodeStateAsUpdate(doc);
  bootstrap.canonical = decodeDraft(bootstrap.state);
  doc.destroy();
  const created = await fixture.db.begin((tx) =>
    createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", [assetId]),
  );
  const target = await media(projectId, actor.userId, 4, 11, "Portrait original");
  const member = await fixture.signup(`${label}-member`);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${projectId}/members`, actor.client, {
    userId: member.userId,
  });
  return {
    actor,
    member,
    auth,
    org,
    projectId,
    id: created.content.id as string,
    assetId,
    key,
    bytes,
    sourceId,
    guideId,
    managedId,
    hiddenId,
    target,
    chapterId: value.chapters[0]!.id,
    source: (bootstrap.canonical as DemoDraft).chapters[0]!.screens[0]!,
  };
}
type Scope = Awaited<ReturnType<typeof setup>>;
function replacement(s: Scope, assetId = s.target.id, keepGuides = true, revision = 1, screen = s.source) {
  return {
    generation: 1,
    action: "replace" as const,
    screenId: s.sourceId,
    expectedScreenDigest: sha(JSON.stringify(screen)),
    replacement: { assetId, altText: "  Portrait description Ω  ", keepGuides },
    expectedRevision: revision,
    sourceOperationId: null,
    expectedOperationId: null,
  };
}
function inverse(operation: any, source: string, action: "undo" | "redo", screen: any) {
  return {
    generation: 1,
    action,
    screenId: operation.screenId,
    expectedScreenDigest: sha(JSON.stringify(screen)),
    replacement: null,
    expectedRevision: null,
    sourceOperationId: source,
    expectedOperationId: operation.operationId,
  };
}
async function media(projectId: string, creatorId: string, width: number, height: number, title: string) {
  const bytes = await sharp({
      create: { width, height, channels: 4, background: "#ba7141" },
    })
      .png()
      .toBuffer(),
    key = newStorageKey(),
    id = createId();
  await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${id},${projectId},${creatorId},'replacement.png',${title},${sha(bytes)},'image/png',${bytes.length},${width},${height},${key},${newStorageKey()})`;
  return { id, key, bytes, width, height };
}
function screen(data: any) {
  return data.draft.chapters[0].screens.find((s: any) => s.id === data.operation.screenId);
}
function native(bytes: Uint8Array) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bytes);
    const root = doc.getMap("draft");
    const identity = (value: any) => (value ? (value._item?.id ?? null) : null);
    return Object.fromEntries(
      ["chapters", "screens", "overlays"].map((key) => {
        const map = root.get(key) as Y.Map<Y.Map<unknown>>;
        return [
          key,
          {
            map: identity(map),
            records: [...map]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([id, record]) => ({
                id,
                map: identity(record),
                fields: [...record]
                  .filter(([, v]) => v instanceof Y.AbstractType)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([name, v]) => ({ name, id: identity(v) })),
              })),
          },
        ];
      }),
    );
  } finally {
    doc.destroy();
  }
}
async function state(s: Scope) {
  return new Uint8Array(
    (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state,
  );
}
async function claims(s: Scope) {
  const rows =
    await fixture.db`SELECT id::text,encoded_state FROM content_history WHERE content_id=${s.id} ORDER BY revision`;
  const expected: string[] = [];
  for (const row of [
    { id: s.id, encoded_state: await state(s), kind: "draft" },
    ...rows.map((r: any) => ({ ...r, kind: "history" })),
  ]) {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, row.encoded_state);
      const draft = decodeDraft(row.encoded_state) as DemoDraft;
      const screens = doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>;
      const ids = [...new Set([...screens.values()].map((v) => v.get("assetId") as string))];
      expect(draft.kind).toBe("demo");
      ids.forEach((id) => expected.push(`${row.kind}:${row.id}:${id}`));
    } finally {
      doc.destroy();
    }
  }
  const actual =
    await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId}`;
  expect(actual.map((r: any) => `${r.reference_kind}:${r.reference_id}:${r.asset_id}`).sort()).toEqual(
    expected.sort(),
  );
}
async function durable(s: Scope) {
  return {
    content: await fixture.db`SELECT to_jsonb(c) AS row FROM contents c WHERE id=${s.id}`,
    draft: await fixture.db`SELECT to_jsonb(d) AS row FROM content_drafts d WHERE content_id=${s.id}`,
    history:
      await fixture.db`SELECT to_jsonb(h) AS row FROM content_history h WHERE content_id=${s.id} ORDER BY id`,
    audits:
      await fixture.db`SELECT to_jsonb(a) AS row FROM audit_events a WHERE target_id=${s.id} ORDER BY id`,
    receipts:
      await fixture.db`SELECT to_jsonb(o) AS row FROM demo_screen_replacement_operations o WHERE content_id=${s.id} ORDER BY id`,
    claims:
      await fixture.db`SELECT to_jsonb(r) AS row FROM media_references r WHERE project_id=${s.projectId} ORDER BY reference_kind,reference_id,asset_id`,
    assets:
      await fixture.db`SELECT to_jsonb(a) AS row FROM media_assets a WHERE project_id=${s.projectId} ORDER BY id`,
    screenMarks:
      await fixture.db`SELECT to_jsonb(w) AS row FROM demo_screen_watermarks w WHERE content_id=${s.id} ORDER BY screen_id,actor_id`,
    guideMarks:
      await fixture.db`SELECT to_jsonb(w) AS row FROM demo_guide_watermarks w WHERE content_id=${s.id} ORDER BY guide_id,actor_id`,
    destinationMarks:
      await fixture.db`SELECT to_jsonb(w) AS row FROM demo_guide_destination_watermarks w WHERE content_id=${s.id} ORDER BY guide_id,actor_id`,
    project: await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`,
  };
}

test("Member replaces landscape with portrait keeping literal Guides, native containers and exact recoverable receipt", async () => {
  const s = await setup("replacement-keep"),
    room = connect(s.member.client, s.id);
  try {
    await room.ready();
    const before = await durable(s),
      identity = native(await state(s)),
      op = crypto.randomUUID(),
      proposal = replacement(s);
    const saved = await request(s.id, op, s.member.client, proposal);
    expect(saved.status).toBe(200);
    const afterScreen = {
      ...s.source,
      assetId: s.target.id,
      width: 4,
      height: 11,
      altText: "  Portrait description Ω  ",
    };
    expect(screen(saved.data)).toEqual(afterScreen);
    expect(Object.keys(saved.data.operation).sort()).toEqual(
      [
        "operationId",
        "action",
        "screenId",
        "beforeDigest",
        "afterDigest",
        "sourceOperationId",
        "generation",
        "revision",
        "history",
      ].sort(),
    );
    expect(saved.data.operation).toEqual({
      operationId: op,
      action: "replace",
      screenId: s.sourceId,
      beforeDigest: sha(JSON.stringify(s.source)),
      afterDigest: sha(JSON.stringify(afterScreen)),
      sourceOperationId: null,
      generation: 1,
      revision: 2,
      history: { before: s.source, after: afterScreen },
    });
    expect(native(await state(s))).toEqual(identity);
    const after = await durable(s);
    expect(after.assets).toEqual(before.assets);
    expect(after.history).toHaveLength(2);
    expect(after.audits).toHaveLength(2);
    expect(after.history[0]).toEqual(before.history[0]);
    await claims(s);
    expect(await Bun.file(join(storageRoot, s.key)).bytes()).toEqual(s.bytes);
    expect(await Bun.file(join(storageRoot, s.target.key)).bytes()).toEqual(s.target.bytes);
    const replay = await request(s.id, op, s.member.client, proposal),
      status = await request(s.id, op, s.member.client);
    expect(replay.status).toBe(200);
    expect(replay.data.recovered).toBe(true);
    expect(status.status).toBe(200);
    expect(status.data.operation).toEqual(saved.data.operation);
    expect(replay.data.operation).toEqual(saved.data.operation);
    expect(await durable(s)).toEqual(after);
  } finally {
    await room.close();
  }
});
test("remove Guides retains captured, managed and independently hidden maps; Undo/Redo restores only owned membership", async () => {
  const s = await setup("replacement-remove"),
    room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const identities = native(await state(s)),
      op = crypto.randomUUID(),
      saved = await request(s.id, op, s.actor.client, replacement(s, s.target.id, false));
    expect(saved.status).toBe(200);
    expect(screen(saved.data).overlays).toEqual([]);
    expect(native(await state(s))).toEqual(identities);
    const removed = new Y.Doc();
    try {
      Y.applyUpdate(removed, await state(s));
      const records = demoGuideRecords(removed);
      for (const id of [s.guideId, s.managedId, s.hiddenId])
        expect(records.find((r) => r.id === id)?.deleted).toBe(true);
      expect(records.find((r) => r.id === s.guideId)?.managed).toBe(true);
    } finally {
      removed.destroy();
    }
    const undone = await request(
      s.id,
      crypto.randomUUID(),
      s.actor.client,
      inverse(saved.data.operation, op, "undo", screen(saved.data)),
    );
    expect(undone.status).toBe(200);
    expect(screen(undone.data)).toEqual(s.source);
    expect(undone.data.operation.history).toBeNull();
    const restored = new Y.Doc();
    try {
      Y.applyUpdate(restored, await state(s));
      expect(demoGuideRecords(restored).find((r) => r.id === s.hiddenId)?.deleted).toBe(true);
    } finally {
      restored.destroy();
    }
    const redone = await request(
      s.id,
      crypto.randomUUID(),
      s.actor.client,
      inverse(undone.data.operation, op, "redo", screen(undone.data)),
    );
    expect(redone.status).toBe(200);
    expect(screen(redone.data)).toEqual(screen(saved.data));
    expect(native(await state(s))).toEqual(identities);
    await claims(s);
    const original = (
      await fixture.db`SELECT before_screen,after_screen FROM demo_screen_replacement_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`
    )[0];
    expect(original).toEqual({
      before_screen: s.source,
      after_screen: screen(saved.data),
    });
  } finally {
    await room.close();
  }
});
test("missing current image is repairable; missing destination and invalid hash/geometry reject without durable effects", async () => {
  const s = await setup("replacement-media"),
    room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    await unlink(join(storageRoot, s.key));
    const missing = await request(s.id, crypto.randomUUID(), s.actor.client, replacement(s));
    expect(missing.status).toBe(200);
    const current = screen(missing.data),
      before = await durable(s);
    expect(
      (await request(s.id, crypto.randomUUID(), s.actor.client, replacement(s, s.assetId, true, 2, current)))
        .status,
    ).toBe(409);
    expect(await durable(s)).toEqual(before);
    // Undo verifies its own destination (the original landscape), not current portrait.
    expect(
      (
        await request(
          s.id,
          crypto.randomUUID(),
          s.actor.client,
          inverse(missing.data.operation, missing.data.operation.operationId, "undo", current),
        )
      ).status,
    ).toBe(409);
    expect(await durable(s)).toEqual(before);
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, s.key, s.bytes);
    await unlink(join(storageRoot, s.target.key));
    const restored = await request(
      s.id,
      crypto.randomUUID(),
      s.actor.client,
      inverse(missing.data.operation, missing.data.operation.operationId, "undo", current),
    );
    expect(restored.status).toBe(200);
    expect(screen(restored.data)).toEqual(s.source);
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, s.target.key, s.target.bytes);
    for (const corrupt of ["sha", "dimensions"] as const) {
      if (corrupt === "sha")
        await fixture.db`UPDATE media_assets SET sha256=${"b".repeat(64)} WHERE id=${s.target.id}`;
      else await fixture.db`UPDATE media_assets SET width=13 WHERE id=${s.target.id}`;
      const pinned = await durable(s);
      expect(
        (await request(s.id, crypto.randomUUID(), s.actor.client, replacement(s, s.target.id, true, 3)))
          .status,
      ).toBe(409);
      expect(await durable(s)).toEqual(pinned);
      await fixture.db`UPDATE media_assets SET sha256=${sha(s.target.bytes)},width=4 WHERE id=${s.target.id}`;
    }
  } finally {
    await room.close();
  }
});
test("strict source/revision/wire and same-Project media authority precede mutation and receipt replay", async () => {
  const s = await setup("replacement-authority"),
    foreign = await setup("replacement-foreign"),
    room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const before = await durable(s);
    for (const [body, status] of [
      [{ ...replacement(s), extra: true }, 422],
      [
        {
          ...replacement(s),
          replacement: { ...replacement(s).replacement, unknown: true },
        },
        422,
      ],
      [{ ...replacement(s), expectedScreenDigest: "b".repeat(64) }, 409],
      [{ ...replacement(s), expectedRevision: 9 }, 409],
      [
        {
          ...replacement(s),
          replacement: {
            ...replacement(s).replacement,
            assetId: foreign.target.id,
          },
        },
        404,
      ],
      [
        {
          ...replacement(s),
          replacement: {
            assetId: s.target.id,
            altText: "   ",
            keepGuides: true,
          },
        },
        422,
      ],
      [
        {
          ...replacement(s),
          replacement: {
            assetId: s.target.id,
            altText: "description",
            keepGuides: "yes",
          },
        },
        422,
      ],
    ] as const) {
      expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(status);
      expect(await durable(s)).toEqual(before);
    }
    expect((await request(s.id, crypto.randomUUID(), foreign.actor.client, replacement(s))).status).toBe(404);
    const op = crypto.randomUUID(),
      proposal = replacement(s),
      saved = await request(s.id, op, s.member.client, proposal);
    expect(saved.status).toBe(200);
    await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.member.userId}`;
    const pinned = await durable(s);
    expect((await request(s.id, op, s.member.client)).status).toBe(404);
    expect((await request(s.id, op, s.member.client, proposal)).status).toBe(404);
    expect(await durable(s)).toEqual(pinned);
  } finally {
    await room.close();
  }
});
test("sequential own replacements B Undo then A Undo preserve original sources using latest family UUID", async () => {
  const s = await setup("replacement-chronology"),
    room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const third = await media(s.projectId, s.actor.userId, 12, 5, "Second landscape"),
      a = crypto.randomUUID(),
      b = crypto.randomUUID();
    const first = await request(s.id, a, s.actor.client, replacement(s));
    expect(first.status).toBe(200);
    const second = await request(
      s.id,
      b,
      s.actor.client,
      replacement(s, third.id, false, 2, screen(first.data)),
    );
    expect(second.status).toBe(200);
    const undoB = await request(
      s.id,
      crypto.randomUUID(),
      s.actor.client,
      inverse(second.data.operation, b, "undo", screen(second.data)),
    );
    expect(undoB.status).toBe(200);
    expect(screen(undoB.data)).toEqual(screen(first.data));
    const undoA = await request(
      s.id,
      crypto.randomUUID(),
      s.actor.client,
      inverse(undoB.data.operation, a, "undo", screen(undoB.data)),
    );
    expect(undoA.status).toBe(200);
    expect(screen(undoA.data)).toEqual(s.source);
    const sources =
      await fixture.db`SELECT operation_id::text,before_screen,after_screen FROM demo_screen_replacement_operations WHERE content_id=${s.id} AND action='replace' ORDER BY revision`;
    expect(sources.map((r: any) => r.before_screen)).toEqual([s.source, screen(first.data)]);
    expect(sources.map((r: any) => r.after_screen)).toEqual([screen(first.data), screen(second.data)]);
    await claims(s);
  } finally {
    await room.close();
  }
});
test("peer replacement and Undo round trip fences older inverse even after later own replacement round trip", async () => {
  const s = await setup("replacement-peer"),
    own = connect(s.actor.client, s.id),
    peer = connect(s.member.client, s.id);
  try {
    await own.ready();
    await peer.ready();
    const a = crypto.randomUUID(),
      first = await request(s.id, a, s.actor.client, replacement(s));
    expect(first.status).toBe(200);
    const p = crypto.randomUUID(),
      changed = await request(
        s.id,
        p,
        s.member.client,
        replacement(s, s.assetId, true, 2, screen(first.data)),
      );
    expect(changed.status).toBe(200);
    const undone = await request(
      s.id,
      crypto.randomUUID(),
      s.member.client,
      inverse(changed.data.operation, p, "undo", screen(changed.data)),
    );
    expect(undone.status).toBe(200);
    expect(screen(undone.data)).toEqual(screen(first.data));
    const b = crypto.randomUUID(),
      ownChange = await request(
        s.id,
        b,
        s.actor.client,
        replacement(s, s.assetId, true, 4, screen(undone.data)),
      );
    expect(ownChange.status).toBe(200);
    const ownUndo = await request(
      s.id,
      crypto.randomUUID(),
      s.actor.client,
      inverse(ownChange.data.operation, b, "undo", screen(ownChange.data)),
    );
    expect(ownUndo.status).toBe(200);
    const before = await durable(s);
    expect(
      (
        await request(
          s.id,
          crypto.randomUUID(),
          s.actor.client,
          inverse(ownUndo.data.operation, a, "undo", screen(ownUndo.data)),
        )
      ).status,
    ).toBe(409);
    expect(await durable(s)).toEqual(before);
  } finally {
    await own.close();
    await peer.close();
  }
});
test("cold old-generation recovery avoids current-image verification and purge scrubs private receipt snapshots", async () => {
  const s = await setup("replacement-cold"),
    room = connect(s.actor.client, s.id),
    op = crypto.randomUUID();
  let saved: any;
  try {
    await room.ready();
    saved = await request(s.id, op, s.actor.client, replacement(s));
    expect(saved.status).toBe(200);
  } finally {
    await room.close();
  }
  await unlink(join(storageRoot, s.key));
  await unlink(join(storageRoot, s.target.key));
  await fixture.db`UPDATE contents SET generation=2 WHERE id=${s.id}`;
  await fixture.db`UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
  const before = await durable(s),
    replay = await request(s.id, op, s.actor.client, replacement(s)),
    status = await request(s.id, op, s.actor.client);
  expect(replay.status).toBe(200);
  expect(status.status).toBe(200);
  expect(replay.data.content.generation).toBe(2);
  expect(status.data.operation).toEqual(saved.data.operation);
  const absent = await request(s.id, crypto.randomUUID(), s.actor.client);
  expect(absent.status).toBe(200);
  expect(absent.data.operation).toBeNull();
  expect(absent.data.content.generation).toBe(2);
  expect(await durable(s)).toEqual(before);
  await fixture.db.begin((tx) => purgeProjectContents(tx, s.projectId));
  const tombstone = (
    await fixture.db`SELECT actor_id::text,operation_id::text,project_id,content_id,before_screen,after_screen,causal_anchor FROM demo_screen_replacement_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`
  )[0];
  expect(tombstone).toEqual({
    actor_id: s.actor.userId,
    operation_id: op,
    project_id: null,
    content_id: null,
    before_screen: null,
    after_screen: null,
    causal_anchor: null,
  });
});

test("raw asset mutation cannot bypass the replacement protocol", async () => {
  const s = await setup("replacement-raw"),
    before = await durable(s),
    doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, await state(s));
    const vector = Y.encodeStateVector(doc),
      map = (doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>).get(s.sourceId)!;
    map.set("assetId", s.target.id);
    map.set("width", 4);
    map.set("height", 11);
    await expect(
      commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1),
    ).rejects.toThrow();
    expect(await durable(s)).toEqual(before);
  } finally {
    doc.destroy();
  }
});
test("foreign replacement Undo round trip fences older managed Guide creation inverse", async () => {
  const s = await setup("replacement-guide-barrier"),
    room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const original = crypto.randomUUID(),
      gap = {
        screenId: s.sourceId,
        previousGuideId: s.managedId,
        nextGuideId: null,
      };
    const added = await request(
      s.id,
      original,
      s.actor.client,
      {
        generation: 1,
        action: "create",
        guideId: null,
        guide: {
          title: "Later Guide",
          accessibleText: "Open finish",
          point: { x: 0.5, y: 0.5 },
          destination: { type: "finish" },
        },
        placement: gap,
        expectedRevision: 1,
        sourceOperationId: null,
        expectedOperationId: null,
      },
      "demo-guide",
    );
    expect(added.status).toBe(200);
    const source = added.data.draft.chapters[0].screens[0],
      peerOp = crypto.randomUUID(),
      changed = await request(s.id, peerOp, s.member.client, replacement(s, s.target.id, true, 2, source));
    expect(changed.status).toBe(200);
    const undone = await request(
      s.id,
      crypto.randomUUID(),
      s.member.client,
      inverse(changed.data.operation, peerOp, "undo", screen(changed.data)),
    );
    expect(undone.status).toBe(200);
    expect(screen(undone.data)).toEqual(source);
    const before = await durable(s);
    expect(
      (
        await request(
          s.id,
          crypto.randomUUID(),
          s.actor.client,
          {
            generation: 1,
            action: "remove",
            guideId: added.data.operation.guideId,
            guide: null,
            placement: gap,
            expectedRevision: null,
            sourceOperationId: original,
            expectedOperationId: original,
          },
          "demo-guide",
        )
      ).status,
    ).toBe(409);
    expect(await durable(s)).toEqual(before);
  } finally {
    await room.close();
  }
});
test("foreign replacement round trip fences older own Screen duplication inverse", async () => {
  const s = await setup("replacement-screen-barrier"),
    room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const original = crypto.randomUUID();
    const duplicated = await request(
      s.id,
      original,
      s.actor.client,
      {
        generation: 1,
        action: "duplicate",
        screenId: s.sourceId,
        screen: null,
        placement: { chapterId: s.chapterId, previousScreenId: s.sourceId, nextScreenId: null },
        expectedRevision: 1,
        sourceOperationId: null,
        expectedOperationId: null,
      },
      "demo-screen",
    );
    expect(duplicated.status).toBe(200);
    const copy = screen(duplicated.data),
      copyScope = { ...s, sourceId: copy.id, source: copy };
    const peerOp = crypto.randomUUID(),
      changed = await request(
        s.id,
        peerOp,
        s.member.client,
        replacement(copyScope, s.target.id, true, 2, copy),
      );
    expect(changed.status).toBe(200);
    const undone = await request(
      s.id,
      crypto.randomUUID(),
      s.member.client,
      inverse(changed.data.operation, peerOp, "undo", screen(changed.data)),
    );
    expect(undone.status).toBe(200);
    expect(screen(undone.data)).toEqual(copy);
    const before = await durable(s);
    const rejected = await request(
      s.id,
      crypto.randomUUID(),
      s.actor.client,
      {
        generation: 1,
        action: "remove",
        screenId: copy.id,
        screen: null,
        placement: duplicated.data.operation.placement,
        expectedRevision: null,
        sourceOperationId: original,
        expectedOperationId: original,
      },
      "demo-screen",
    );
    expect(rejected.status).toBe(409);
    expect(await durable(s)).toEqual(before);
  } finally {
    await room.close();
  }
});
test("JSONB snapshot key ordering preserves exact recovery; extra original fields fail before inverse mutation", async () => {
  const s = await setup("replacement-snapshot"),
    room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const op = crypto.randomUUID(),
      saved = await request(s.id, op, s.actor.client, replacement(s));
    expect(saved.status).toBe(200);
    const reordered = Object.fromEntries(Object.entries(saved.data.operation.history.after).reverse());
    await fixture.db`UPDATE demo_screen_replacement_operations SET after_screen=${JSON.stringify(reordered)}::text::jsonb WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`;
    const before = await durable(s),
      status = await request(s.id, op, s.actor.client);
    expect(status.status).toBe(200);
    expect(status.data.operation).toEqual(saved.data.operation);
    expect(await durable(s)).toEqual(before);
    const restored = await request(
      s.id,
      crypto.randomUUID(),
      s.actor.client,
      inverse(saved.data.operation, op, "undo", screen(saved.data)),
    );
    expect(restored.status).toBe(200);
    // The SQL constraint rejects extra top-level snapshot fields independently.
    await expect(
      (async () => {
        await fixture.db`UPDATE demo_screen_replacement_operations SET after_screen=${JSON.stringify({ ...reordered, unexpected: true })}::text::jsonb WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`;
      })(),
    ).rejects.toThrow();
    const corruptBefore = structuredClone(saved.data.operation.history.before);
    const corruptAfter = structuredClone(saved.data.operation.history.after);
    // Keep-mode requires equal Guide arrays; corrupt both to exercise deep validation.
    corruptBefore.overlays[0].unexpected = true;
    corruptAfter.overlays[0].unexpected = true;
    await fixture.db`UPDATE demo_screen_replacement_operations SET before_screen=${JSON.stringify(corruptBefore)}::text::jsonb, after_screen=${JSON.stringify(corruptAfter)}::text::jsonb WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`;
    const corrupted = await durable(s);
    expect(
      (
        await request(
          s.id,
          crypto.randomUUID(),
          s.actor.client,
          inverse(restored.data.operation, op, "redo", screen(restored.data)),
        )
      ).status,
    ).toBe(409);
    expect(await durable(s)).toEqual(corrupted);
  } finally {
    await room.close();
  }
});
for (const mode of ["lease", "expiry"] as const)
  test(`final ${mode} guard rolls back replacement, claims, audit, causality and receipt`, async () => {
    const s = await setup(`replacement-final-${mode}`),
      before = await durable(s);
    let reached = false;
    if (mode === "expiry")
      await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
    await expect(
      commitDemoScreenReplacementOperation(
        fixture.db,
        { storageRoot, maxFileBytes: 1 },
        s.auth,
        s.id,
        crypto.randomUUID(),
        replacement(s),
        1,
        async () => {
          reached = true;
          if (mode === "lease") throw Error("Synthetic owner lost");
          await Bun.sleep(550);
        },
      ),
    ).rejects.toThrow(mode === "lease" ? "Synthetic owner lost" : "Sign in");
    expect(reached).toBe(true);
    expect(await durable(s)).toEqual(before);
  }, 15000);
test("Audit insertion failure rolls back replacement state and all reference/receipt effects", async () => {
  const s = await setup("replacement-audit-rollback"),
    room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const before = await durable(s);
    await fixture.db.unsafe(
      "CREATE FUNCTION reject_screen_replacement() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.demo_screen_replaced' THEN RAISE EXCEPTION 'Synthetic rollback'; END IF; RETURN NEW; END $$",
    );
    await fixture.db.unsafe(
      "CREATE TRIGGER reject_screen_replacement BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_screen_replacement()",
    );
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, replacement(s))).status).toBe(503);
    expect(await durable(s)).toEqual(before);
  } finally {
    await fixture.db.unsafe("DROP TRIGGER IF EXISTS reject_screen_replacement ON audit_events");
    await fixture.db.unsafe("DROP FUNCTION IF EXISTS reject_screen_replacement()");
    await room.close();
  }
});
