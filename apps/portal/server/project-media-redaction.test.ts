import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import sharp from "sharp";
import { createHttpFixture } from "./http-test-fixture";

let root: string;
let fixture: ReturnType<typeof createHttpFixture>;
beforeAll(async () => {
  root = await mkdtemp("/tmp/ossie-library-redaction-");
  fixture = createHttpFixture({ storageRoot: root });
  await fixture.setup();
});
afterAll(async () => {
  await fixture?.teardown();
  if (root) await rm(root, { recursive: true, force: true });
});

test("portal Media Library saves one verified blacked-out copy and preserves the original", async () => {
  const owner = await fixture.signup("redaction-library-owner");
  const outsider = await fixture.signup("redaction-library-outsider");
  const organization = await fixture.organization(owner.client, "redaction-library");
  const project = await fixture.request(`/api/organizations/${organization}/projects`, owner.client, {
    name: "Library Redaction", slug: "library-redaction",
  });
  const projectId = project.data.project.id;
  const media = `/api/projects/${projectId}/media`;
  const original = await sharp({ create: { width: 10, height: 8, channels: 4, background: "#f753a4" } }).png().toBuffer();
  const uploaded = await fetch(`${fixture.origin}${media}/uploads/${crypto.randomUUID()}?filename=original.png`, {
    method: "POST", headers: { cookie: owner.client.cookie, origin: fixture.origin, "Content-Type": "image/png" },
    body: new Uint8Array(original),
  });
  expect(uploaded.status).toBe(201);
  const { asset: source } = await uploaded.json();
  const operationId = crypto.randomUUID();
  const path = `${media}/${source.id}/redact/${operationId}`;
  const proposal = { region: { x: .2, y: .25, width: .4, height: .5 } };
  expect((await fixture.request(path, owner.client)).data).toEqual({ operationId, asset: null });
  expect((await fixture.request(path, outsider.client, proposal)).status).toBe(404);
  const saves = await Promise.all([fixture.request(path, owner.client, proposal), fixture.request(path, owner.client, proposal)]);
  expect(saves.map(save => save.status).sort()).toEqual([200, 201]);
  const copyId = saves[0].data.asset.id;
  expect(saves[1].data.asset).toMatchObject({ id: copyId, projectId, sourceAssetId: source.id, sourceType: "derivative", usageCount: 0 });
  expect((await fixture.request(path, owner.client)).data.asset.id).toBe(copyId);
  expect((await fixture.request(path, owner.client, { region: { ...proposal.region, x: .3 } })).status).toBe(409);
  const download = (id: string) => fetch(`${fixture.origin}${media}/${id}/original`, { headers: { cookie: owner.client.cookie } });
  const unchanged = Buffer.from(await (await download(source.id)).arrayBuffer());
  expect(unchanged).toEqual(original);
  const pixels = await sharp(Buffer.from(await (await download(copyId)).arrayBuffer())).raw().toBuffer();
  expect(Array.from(pixels.subarray(0, 4))).toEqual([247, 83, 164, 255]);
  expect(Array.from(pixels.subarray(88, 92))).toEqual([0, 0, 0, 255]);
  expect((await fixture.request(`${media}/${copyId}/delete`, owner.client, { revision: 1 })).status).toBe(200);
  expect((await fixture.request(path, owner.client)).status).toBe(410);
});
