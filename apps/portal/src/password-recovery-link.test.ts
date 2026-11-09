import { expect, test } from "bun:test";
import { recoveryReturnPath, resetLinkToken } from "./password-recovery-link";

test("reset credentials are read only from the bounded URL fragment grammar", () => {
  const token = "A".repeat(42) + "_";
  expect(resetLinkToken(`#token=${token}`)).toBe(token);
  for (const hash of ["", "#token=", "#token=short", `#token=${token}A`, "#token=https://example.test", "#token=%00"])
    expect(resetLinkToken(hash)).toBe("");
});

test("recovery only returns to recognized local account entry routes", () => {
  const invitation = `/invitations/${"A".repeat(43)}`;
  for (const destination of ["/signin", "/signin?updated=password", invitation, "/extension/connect?instanceId=local"])
    expect(recoveryReturnPath(destination)).toBe(destination);
  for (const destination of [null, "https://outside.example", "//outside.example", "/\\outside.example", "/signin\r\nLocation:outside", "/projects/private", "/signin#token=private"])
    expect(recoveryReturnPath(destination)).toBe("/signin");
});
