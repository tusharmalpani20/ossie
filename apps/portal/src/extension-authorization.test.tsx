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
  expect(html).not.toContain("Approve this request to connect the extension to your account.");
  expect(html).not.toContain("Do not share this code.");
  expect(html).not.toContain("Approve extension access");
  expect(html).not.toContain("extension-approval-code");
});
test("valid pre-approval retains consent boundaries and named icon actions without an issued code", () => {
  const html = renderRequest(valid);
  expect(html).toContain("Approve this request to connect the extension to your account.");
  expect(html).toContain("Approve extension access");
  expect(html).toContain("Only approve a request you started in Ossie.");
  expect(html).toContain("Portal sign-out does not sign out the extension.");
  expect(html).toContain("Capture requires a separate action.");
  expect(html).toContain('aria-label="Sign out"');
  expect(html).toContain('aria-label="Approve extension access"');
  expect(html).toContain('aria-label="Back to Ossie"');
  expect(html).not.toContain("Do not share this code.");
  expect(html).not.toContain("expires after five minutes.");
});
test("invalid request preserves account-refresh recovery without code instructions", () => {
  const html = renderRequest({}, "Temporary read failure.");
  expect(html).toContain("Check account");
  expect(html).toContain("Temporary read failure.");
  expect(html).not.toContain("Do not share this code.");
});

test.each(invalidRequests)("automatic invalid request cannot expose a handoff payload or approval action", params => {
  const html = renderRequest({ ...params, handoff: "automatic" });
  expect(html).toContain("This extension request is incomplete or invalid.");
  expect(html).not.toContain("data-ossie-extension-approval");
  expect(html).not.toContain('aria-label="Approve extension access"');
  expect(html).not.toContain("No code to copy.");
});
test("automatic pre-approval has no handoff code while legacy URLs retain their ordinary instructions", () => {
  const automatic = renderRequest({ ...valid, handoff: "automatic" });
  expect(automatic).toContain("Approve to connect. No code to copy.");
  expect(automatic).not.toContain("data-ossie-extension-approval");
  expect(automatic).not.toContain("extension-approval-code");
  const legacy = renderRequest(valid);
  expect(legacy).toContain("Approve this request to connect the extension to your account.");
  expect(legacy).not.toContain("No code to copy.");
  expect(legacy).not.toContain("data-ossie-extension-approval");
});
