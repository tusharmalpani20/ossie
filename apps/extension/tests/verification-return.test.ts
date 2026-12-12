import { afterEach, expect, test } from "bun:test";
import type { ConnectionState } from "../src/extension-types";
import { verifyInstance } from "../src/runtime-client";
import { pendingVerification, rememberVerification } from "../src/verification-return";

const original = Object.getOwnPropertyDescriptor(globalThis, "chrome");
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "chrome", original);
  else Reflect.deleteProperty(globalThis, "chrome");
});

const origin = "http://localhost:5173";
const empty: ConnectionState = {
  instance: null, user: null, organization: null, project: null,
  pendingSignIn: false, signoutUnknown: false, exchangeUnknown: false, sessionExpiresAt: null,
};
const verified: ConnectionState = {
  ...empty, instance: { origin, id: "test", label: "Local Ossie", protocolMajor: 1, capture: true },
};

function browser(granted: boolean, state = empty) {
  const storage: Record<string, unknown> = {};
  const calls: unknown[] = [];
  const session = {
    set: async (values: Record<string, unknown>) => Object.assign(storage, values),
    get: async () => storage,
    remove: async (key: string) => delete storage[key],
  };
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: {
    storage: { session },
    permissions: {
      // The original popup never receives a reply once Chrome closes it.
      request: (permission: unknown) => { calls.push(permission); return new Promise(() => {}); },
      contains: async (permission: unknown) => { calls.push(permission); return granted; },
    },
    runtime: {
      sendMessage: async (message: { action: string }) => {
        calls.push(message);
        return { ok: true, data: message.action === "state" ? state : verified };
      },
    },
  } });
  return { storage, calls };
}

test("a reopened popup verifies the exact granted origin once without signing in", async () => {
  const { storage, calls } = browser(true);
  void verifyInstance(origin + "/projects?private=123", () => {}, { previous: null });
  const permission = { origins: ["http://localhost/*"] };
  expect(calls).toEqual([permission]);
  const resume = (await pendingVerification(empty))!;
  expect(Object.values(storage)).toEqual([{ origin, previous: null, expiresAt: expect.any(Number) }]);
  expect(await verifyInstance(origin, () => {}, { previous: null, resume })).toEqual(verified);
  expect(calls).toEqual([permission, permission, { action: "state" }, { action: "verify", origin }]);
  expect(await pendingVerification(empty)).toBeNull();
});

test("a denied permission does not retry or dispatch verification", async () => {
  const { calls } = browser(false);
  const resume = await rememberVerification(origin, null);
  await expect(verifyInstance(origin, () => {}, { previous: null, resume })).rejects.toThrow("Allow access");
  expect(calls).toEqual([{ origins: ["http://localhost/*"] }]);
  expect(await pendingVerification(empty)).toBeNull();
});

test("expired, changed and sign-in-pending contexts cannot resume a verification", async () => {
  browser(true);
  const record = (await rememberVerification(origin, null))!;
  record.expiresAt = Date.now() - 1;
  expect(await pendingVerification(empty)).toBeNull();
  for (const state of [verified, { ...empty, pendingSignIn: true }, { ...empty, exchangeUnknown: true }]) {
    await rememberVerification(origin, null);
    expect(await pendingVerification(state)).toBeNull();
    expect(await pendingVerification(empty)).toBeNull();
  }
});

test("a later request for a different port survives stale verification cleanup", async () => {
  const { calls } = browser(true);
  const resume = await rememberVerification(origin, null);
  const next = await rememberVerification("http://localhost:4173", null);
  await expect(verifyInstance(origin, () => {}, { previous: null, resume })).rejects.toThrow("changed");
  expect(calls).toHaveLength(2);
  expect(await pendingVerification(empty)).toEqual(next);
});
