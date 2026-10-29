import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
// The portal navigation module initializes against browser globals at import.
const browserGlobals = new Map(["location", "history", "window"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
Object.defineProperty(globalThis, "location", { configurable: true, value: { origin: "https://ossie.example.test", pathname: "/extension/connect", search: "" } });
Object.defineProperty(globalThis, "history", { configurable: true, value: { state: null, replaceState: () => {} } });
Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
const { ExtensionAuthorization } = await import("./ExtensionAuthorization");
for (const [key, descriptor] of browserGlobals) {
  if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
}

const valid = { instanceId: "01K6M000000000000000000001", codeChallenge: "A".repeat(43), credentialDigest: "a".repeat(64) };
function renderRequest(params: Record<string, string>, sessionError = "") {
  const location = Object.getOwnPropertyDescriptor(globalThis, "location"), storage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "location", { configurable: true, value: { origin: "https://ossie.example.test" } });
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: () => null } });
  try {
    return renderToStaticMarkup(<ExtensionAuthorization route={`/extension/connect?${new URLSearchParams(params)}`}
      user={{ id: "01K6M000000000000000000002", name: "Portal tester", email: "tester@example.test" }}
      sessionError={sessionError} onSession={() => {}} onSignOut={() => {}} signingOut={false} onRefresh={async () => {}} />);
  } finally {
    if (location) Object.defineProperty(globalThis, "location", location); else Reflect.deleteProperty(globalThis, "location");
    if (storage) Object.defineProperty(globalThis, "sessionStorage", storage); else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
}
const invalidRequests: Record<string, string>[] = [
  {}, { instanceId: valid.instanceId }, { ...valid, instanceId: "not-an-instance" },
  { ...valid, codeChallenge: "B".repeat(43) }, { ...valid, credentialDigest: "A".repeat(64) },
];
test.each(invalidRequests)("invalid/incomplete request keeps recovery without absent-code instructions", params => {
  const html = renderRequest(params);
  expect(html).toContain("This extension request is incomplete or invalid.");
  expect(html).toContain("Return to the extension and open a new sign-in request.");
  expect(html).toContain("Back to Ossie");
  expect(html).not.toContain("Approve access to this instance, then copy");
  expect(html).not.toContain("Do not share this code.");
  expect(html).not.toContain("Approve extension access");
  expect(html).not.toContain("extension-approval-code");
});
test("valid pre-approval retains forward-looking instructions without referring to an issued code", () => {
  const html = renderRequest(valid);
  expect(html).toContain("Approve access to this instance, then copy");
  expect(html).toContain("Approve extension access");
  expect(html).toContain("Only approve if you started this request");
  expect(html).toContain("Signing out of the portal does not sign out the extension.");
  expect(html).not.toContain("Do not share this code.");
  expect(html).not.toContain("expires after five minutes.");
});
test("invalid request preserves account-refresh recovery without code instructions", () => {
  const html = renderRequest({}, "Temporary read failure.");
  expect(html).toContain("Check account");
  expect(html).toContain("Temporary read failure.");
  expect(html).not.toContain("Do not share this code.");
});
