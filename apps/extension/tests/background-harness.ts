// Run in a fresh Bun process so service-worker module state never crosses cases.
import assert from "node:assert/strict";

const scenario = Bun.argv[2];
const extensionId = "a".repeat(32);
const popupUrl = `chrome-extension://${extensionId}/popup.html`;
const origin = "https://fixture.example";
const credential = "A".repeat(43);
const actor = {
  id: "00000000000000000000000001",
  name: "Fixture user",
  email: "fixture@example.test",
};
const organization = {
  id: "00000000000000000000000002",
  name: "Private Organization",
  slug: "private",
  role: "member",
  internalTheme: "ossie-pop",
};
const project = {
  id: "00000000000000000000000003",
  organizationId: organization.id,
  name: "Private Project",
  slug: "private-project",
  role: "member",
};
let stored = {
  version: 1,
  instance: {
    id: "00000000000000000000000004",
    origin,
    label: "Fixture instance",
    protocolMajor: 1,
    capture: false,
  },
  user: actor,
  credential,
  sessionExpiresAt: "2099-01-01T00:00:00.000Z",
  organization,
  project,
  handoff: null,
  signoutUnknown: false,
};
let readCount = 0;
let writeCount = 0;
let networkCount = 0;
let shortcut = "Alt+Shift+P";
let commandsFail = false;
const captureRecord = {
  version: 1, scope: { instanceId: stored.instance.id, origin, actorId: actor.id, organizationId: organization.id, projectId: project.id, kind: "document", instanceLabel: "Fixture", organizationName: organization.name, projectName: project.name },
  createOperationId: "3b749df4-2b8a-45b1-89e4-a11f9ce4e612", serverReceipt: null, localState: "paused", pendingAction: null, finish: null, saved: null, error: null,
};
let storageFails = !["sender", "appearance"].includes(scenario || "");
let rejectAccess!: (reason: Error) => void;
const accessReady =
  scenario === "initialization"
    ? new Promise<void>((_resolve, reject) => {
        rejectAccess = reject;
      })
    : Promise.resolve();
type Sender = { id: string; url: string };
type Reply = {
  ok: boolean;
  data?: Record<string, unknown>;
  state?: Record<string, unknown>;
  error?: string;
  status?: number;
};
let listener!: (
  args: Record<string, unknown>,
  sender: Sender,
  respond: (reply: Reply) => void,
) => boolean;
const chromeMock = {
  storage: {
    local: {
      setAccessLevel: ({ accessLevel }: { accessLevel: string }) => {
        assert.equal(accessLevel, "TRUSTED_CONTEXTS");
        return accessReady;
      },
      get: async () => {
        readCount++;
        return { "ossie.connection": structuredClone(stored), ...(["shortcut", "appearance"].includes(scenario || "") ? { "ossie.capture": structuredClone(captureRecord) } : {}) };
      },
      set: async (value: { "ossie.connection": typeof stored }) => {
        writeCount++;
        if (storageFails) throw new Error("Synthetic device quota failure");
        stored = structuredClone(value["ossie.connection"]);
      },
    },
  },
  permissions: { contains: async () => true },
  commands: { getAll: async () => { if (commandsFail) throw new Error("Private synthetic Chrome detail"); return [{ name: "pause-capture", shortcut }]; } },
  runtime: {
    id: extensionId,
    getURL: (path: string) => `chrome-extension://${extensionId}/${path}`,
    onMessage: {
      addListener: (value: typeof listener) => {
        listener = value;
      },
    },
  },
};
(globalThis as unknown as { chrome: typeof chromeMock }).chrome = chromeMock;
globalThis.fetch = (async (
  input: string | URL | Request,
  options?: RequestInit,
) => {
  networkCount++;
  const url = new URL(String(input));
  assert.equal(url.origin, origin, "Broker must use the exact saved origin");
  assert.equal(options?.credentials, "omit");
  assert.equal(options?.redirect, "error");
  if (url.pathname === "/.well-known/ossie") {
    assert.equal(new Headers(options?.headers).get("Authorization"), null);
    if (scenario === "discovery-html") return new Response("<html>Different application</html>", { status: 200 });
    if (scenario === "discovery-404") return Response.json({ error: "No discovery endpoint" }, { status: 404 });
    throw new TypeError("Synthetic unreachable instance");
  }
  assert.equal(
    new Headers(options?.headers).get("Authorization"),
    `Bearer ${credential}`,
  );
  if (scenario === "session" && url.pathname === "/api/extension/session") {
    return Response.json({ error: "Sign in again." }, { status: 401 });
  }
  if (url.pathname === "/api/extension/session") {
    return Response.json({
      user: actor,
      session: {
        id: "00000000000000000000000005",
        expiresAt: "2099-01-01T00:00:00.000Z",
      },
    });
  }
  if (url.pathname === `/api/extension/organizations/${organization.id}`) {
    return scenario === "organization"
      ? Response.json({ error: "Unavailable." }, { status: 404 })
      : Response.json({ organization: scenario === "appearance" ? { ...organization, internalTheme: "atelier", internalFontPair: "quiet-current" } : organization });
  }
  if (
    url.pathname === `/api/extension/projects/${project.id}` &&
    scenario === "project"
  ) {
    return Response.json({ error: "Unavailable." }, { status: 404 });
  }
  if (scenario === "appearance" && url.pathname === `/api/extension/projects/${project.id}`) return Response.json({ project });
  throw new Error("Unexpected fixture request");
}) as typeof fetch;

await import(Bun.env.OSSIE_TEST_BACKGROUND_MODULE || "../src/background.ts");
function dispatch(
  args: Record<string, unknown>,
  sender = { id: extensionId, url: popupUrl },
) {
  return new Promise<Reply>((resolve) => listener(args, sender, resolve));
}
function noCredential(reply: Reply) {
  assert(
    !JSON.stringify(reply).includes(credential),
    "Broker reply must not disclose the credential",
  );
  assert(
    !("credential" in (reply.data || reply.state || {})),
    "Credential must remain broker-owned",
  );
}
if (scenario === "shortcut") {
  const first = await dispatch({ action: "captureState" });
  assert.equal(first.ok, true); assert.equal(first.data?.shortcut, "Alt+Shift+P");
  shortcut = "Ctrl+Shift+Y";
  const changed = await dispatch({ action: "captureState" });
  assert.equal(changed.ok, true); assert.equal(changed.data?.shortcut, shortcut);
  shortcut = "";
  assert.equal((await dispatch({ action: "captureState" })).data?.shortcut, null);
  shortcut = "Ctrl+Shift+Y";
  await dispatch({ action: "captureState" });
  commandsFail = true;
  const unavailable = await dispatch({ action: "captureState" });
  assert.equal(unavailable.ok, true); assert.equal(unavailable.data?.shortcut, null);
  assert(!JSON.stringify(unavailable).includes("Private synthetic"));
  assert.equal(networkCount, 0); assert.equal(writeCount, 0);
} else if (scenario === "appearance") {
  const before = await dispatch({ action: "captureState" }); assert.equal(before.ok, true);
  const changed = await dispatch({ action: "refresh" }); assert.equal(changed.ok, true);
  assert.deepEqual(changed.data?.organization, { ...organization, internalTheme: "atelier", internalFontPair: "quiet-current" });
  assert.deepEqual(changed.data?.project, project);
  const after = await dispatch({ action: "captureState" }); assert.equal(after.ok, true); assert.deepEqual(after.data, before.data);
  assert.deepEqual((stored.organization as typeof organization & { internalFontPair?: string }).internalFontPair, "quiet-current");
  const blocked = await dispatch({ action: "selectDestination", organizationId: "different", projectId: "different" });
  assert.equal(blocked.ok, false); assert.deepEqual((await dispatch({ action: "captureState" })).data, before.data);
  noCredential(changed);
} else if (scenario === "initialization") {
  const pending = dispatch({ action: "state" });
  rejectAccess(new Error("Synthetic protection initialization failure"));
  assert.equal((await pending).ok, false);
  assert.equal(
    (await dispatch({ action: "state" })).ok,
    false,
    "Every later message must still fail closed",
  );
  assert.equal(readCount, 0);
  assert.equal(writeCount, 0);
  assert.equal(networkCount, 0);
} else if (scenario === "sender") {
  const wrongUrl = await dispatch(
    { action: "state" },
    { id: extensionId, url: "https://fixture.example/page" },
  );
  const wrongExtension = await dispatch(
    { action: "state" },
    { id: "b".repeat(32), url: popupUrl },
  );
  assert.equal(wrongUrl.ok, false);
  assert.equal(wrongExtension.ok, false);
  assert.equal(
    readCount,
    0,
    "Untrusted senders must not read extension storage",
  );
  assert.equal(networkCount, 0);
  const own = await dispatch({ action: "state" });
  assert.equal(own.ok, true);
  noCredential(own);
} else if (scenario?.startsWith("discovery-")) {
  Object.assign(stored, { credential: null, user: null, organization: null, project: null });
  storageFails = false;
  const result = await dispatch({ action: "verify", origin });
  assert.equal(result.ok, false);
  assert.equal(result.status, scenario === "discovery-unreachable" ? 0 : 422);
  assert.equal(networkCount, 1);
  assert.equal(writeCount, 0, "An incompatible response must not replace the saved instance");
  noCredential(result);
} else {
  assert(["session", "organization", "project"].includes(scenario || ""));
  const removed = await dispatch({ action: "refresh" });
  assert.equal(
    removed.ok,
    false,
    "Storage failure must not claim durable success",
  );
  assert(
    removed.state,
    "Confirmed removal must still supply a cleared display state",
  );
  assert.equal(removed.state.project, null);
  assert.equal(removed.state.organization === null, scenario !== "project");
  assert.equal(removed.state.user === null, scenario === "session");
  noCredential(removed);
  // The failed write left the old durable snapshot untouched. A subsequent
  // public state read must honor known authority removal rather than resurrect it.
  assert(stored.project && stored.user);
  const after = await dispatch({ action: "state" });
  assert.equal(after.ok, true);
  assert.equal(after.data?.project, null);
  assert.equal(after.data?.organization === null, scenario !== "project");
  assert.equal(after.data?.user === null, scenario === "session");
  noCredential(after);
  if (scenario === "session") {
    const denied = await dispatch({ action: "organizations" });
    assert.equal(denied.ok, false);
    assert.equal(
      networkCount,
      1,
      "Known-revoked credential must not make another private collection request",
    );
  }
  storageFails = false;
  const repaired = await dispatch({
    action: "label",
    label: "Renamed fixture",
  });
  assert.equal(repaired.ok, true);
  assert.equal(
    stored.project,
    null,
    "Next successful write must persist the cleared authority state",
  );
  assert.equal(stored.organization === null, scenario !== "project");
  assert.equal(stored.user === null, scenario === "session");
  assert.equal(stored.credential === null, scenario === "session");
  noCredential(repaired);
}
process.stdout.write(JSON.stringify({ passed: true, scenario }));
