import { expect, test } from "bun:test";
import {
  readRestoreIdentity,
  restoreRecoveryKey,
  saveRestoreIdentity,
  type RestoreIdentity,
} from "./document-restore-recovery";
function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key) {
      return values.get(key) ?? null;
    },
    key(index) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key) {
      values.delete(key);
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
}
const identity: RestoreIdentity = {
  actorId: "01M3X3NM5ND9DCTEP1M1ERS5BP",
  projectId: "01M3X3NM5ND9DCTEP1M1ERS5BQ",
  contentId: "01M3X3NM5ND9DCTEP1M1ERS5BR",
  historyId: "01M3X3NM5ND9DCTEP1M1ERS5BS",
  operationId: "71585915-3a51-4b63-b741-f14d8ad6ba91",
  expectedGeneration: 2,
  expectedRevision: 19,
};
test("reload retains exact restore guards without snapshot prose and rejects another actor scope", () => {
  const store = storage();
  saveRestoreIdentity(store, identity);
  expect(readRestoreIdentity(store, identity)).toEqual(identity);
  expect(store.getItem(restoreRecoveryKey(identity))).toBe(
    JSON.stringify(identity),
  );
  expect(
    readRestoreIdentity(store, {
      ...identity,
      actorId: "01M3X3NM5ND9DCTEP1M1ERS5BT",
    }),
  ).toBeNull();
});
test("malformed recovery identity is removed rather than becoming a repeat operation", () => {
  const store = storage(),
    key = restoreRecoveryKey(identity);
  for (const value of [
    { ...identity, expectedRevision: 1.5 },
    { ...identity, operationId: "------------------------------------" },
    { ...identity, title: "Private title" },
    { ...identity, historyId: "Z1M3X3NM5ND9DCTEP1M1ERS5BS" },
    { ...identity, historyId: identity.historyId.toLowerCase() },
  ]) {
    store.setItem(key, JSON.stringify(value));
    expect(readRestoreIdentity(store, identity)).toBeNull();
    expect(store.getItem(key)).toBeNull();
  }
});
test("failed or silently dropped recovery storage prevents submission", () => {
  const store = storage();
  store.setItem = () => {};
  expect(() => saveRestoreIdentity(store, identity)).toThrow("recovery");
  store.setItem = () => {
    throw new Error("disabled");
  };
  expect(() => saveRestoreIdentity(store, identity)).toThrow("recovery");
});
