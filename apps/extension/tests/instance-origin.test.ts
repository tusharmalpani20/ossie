import { describe, expect, test } from "bun:test";
import { instanceHostPermission, normalizeInstanceOrigin } from "../src/instance-origin";

describe("extension instance boundary", () => {
  test("normalizes identity and reports discarded private paths", () => {
    expect(normalizeInstanceOrigin(" HTTPS://TEAM.EXAMPLE:443/projects/private?q=secret#step ")).toEqual({ origin: "https://team.example", removedPath: true });
    expect(normalizeInstanceOrigin("https://team.example/")).toEqual({ origin: "https://team.example", removedPath: false });
    expect(normalizeInstanceOrigin("https://team.example:444/").origin).toBe("https://team.example:444");
  });
  test("rejects remote HTTP, credentials, malformed and non-network inputs", () => {
    for (const input of ["http://team.example", "https://user:password@team.example", "file:///tmp/capture", "chrome://settings", "javascript:alert(1)", "team.example", "https://bad_host.example", "https://-bad.example", "https://intranet", "http://localhost.evil.example", "http://127.0.0.2"]) expect(() => normalizeInstanceOrigin(input)).toThrow();
  });
  test("allows explicit loopback development and limits Chrome host permission", () => {
    for (const input of ["http://localhost:4000", "http://127.0.0.1:4000", "http://[::1]:4000"]) expect(normalizeInstanceOrigin(input).origin).toBe(input);
    expect(instanceHostPermission("https://team.example:444")).toBe("https://team.example/*");
    expect(instanceHostPermission("http://localhost:4000")).toBe("http://localhost/*");
  });
});
