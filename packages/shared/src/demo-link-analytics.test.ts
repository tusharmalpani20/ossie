import { expect, test } from "bun:test";
import * as shared from "./index";
const visitKey = "ab".repeat(32), screenId = "01K6M000000000000000000001", guideId = "01K6M000000000000000000002";

test("Demo events identify verified view, reached Screen or explicit Finish without declaring completion", () => {
  expect(typeof shared.validateDemoLinkAnalyticsEvent).toBe("function");
  for (const event of [{ kind: "view", visitKey }, { kind: "reached", visitKey, screenId }, { kind: "finish", visitKey, screenId, guideId }] as const)
    expect(shared.validateDemoLinkAnalyticsEvent(event)).toEqual(event);
  for (const event of [{ kind: "finish", visitKey, screenId }, { kind: "finish", visitKey, guideId },
    { kind: "finish", visitKey, screenId, guideId, completed: true }, { kind: "reached", visitKey, screenId, guideId },
    { kind: "reached", visitKey, stepId: screenId }, { kind: "view", visitKey, screenId },
    { kind: "complete", visitKey, screenId, guideId }, { kind: "finish", visitKey, screenId: screenId.toLowerCase(), guideId },
    { kind: "finish", visitKey, screenId, guideId: "81K6M000000000000000000002" },
    ...["A".repeat(64), "ab".repeat(31), "gg".repeat(32)].map(visitKey => ({ kind: "view", visitKey })),
    ...["title", "text", "referrer", "userId"].map(key => ({ kind: "view", visitKey, [key]: "private" })),
    null, [], Object.create({ kind: "view", visitKey })]) expect(shared.validateDemoLinkAnalyticsEvent(event)).toBeNull();
  expect(shared.validateDocumentLinkAnalyticsEvent({ kind: "finish", visitKey, screenId, guideId })).toBeNull();
});
