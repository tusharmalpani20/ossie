import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchCimdMetadata, fetchPinnedCimdResponse } from "./cimd-transport";

test("client metadata fetching refuses non-HTTPS, writes and private network addresses", async () => {
  for (const url of [
    "http://public.example/registration.json",
    "https://127.0.0.1/registration.json",
    "https://[::ffff:127.0.0.1]/registration.json",
    "https://169.254.169.254/registration.json",
    "https://metadata.google.internal/registration.json",
  ]) {
    await expect(fetchCimdMetadata(url)).rejects.toThrow("metadata endpoint is unavailable");
  }
  await expect(fetchCimdMetadata("https://public.example/registration.json", { method: "POST" }))
    .rejects.toThrow("metadata endpoint is unavailable");
});

test("the Bun HTTP transport dials the pinned address, checks TLS hostname, and refuses redirects", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-cimd-"));
  let listener: ReturnType<typeof Bun.serve> | undefined;
  try {
    const host = "unresolvable-mcp-fixture.invalid";
    const key = join(directory, "key.pem");
    const cert = join(directory, "cert.pem");
    const generate = Bun.spawn(["openssl", "req", "-new", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-days", "1", "-subj", `/CN=${host}`, "-addext", `subjectAltName=DNS:${host}`, "-keyout", key, "-out", cert],
    { stdout: "ignore", stderr: "pipe" });
    if (await generate.exited !== 0) throw new Error(await new Response(generate.stderr).text());
    let seen = 0;
    listener = Bun.serve({
      hostname: "127.0.0.1", port: 0, tls: { key: Bun.file(key), cert: Bun.file(cert) },
      fetch(request) {
        seen++;
        if (new URL(request.url).pathname === "/redirect") return Response.redirect(`https://${host}/second`);
        return Response.json({ host: request.headers.get("host") });
      },
    });
    const authority = `${host}:${listener.port}`;
    const ca = await Bun.file(cert).text();
    const fetchPinned = (path: string, domain = host) => {
      const url = new URL(`https://${domain}:${listener!.port}${path}`);
      return fetchPinnedCimdResponse(new Request(url), url, "127.0.0.1", AbortSignal.timeout(3000), ca);
    };
    expect(await (await fetchPinned("/registration.json")).json()).toEqual({ host: authority });
    await expect(fetchPinned("/registration.json", "wrong-client.invalid")).rejects.toThrow();
    await expect(fetchPinned("/redirect")).rejects.toThrow("redirected the request");
    expect(seen).toBe(2);
  } finally {
    listener?.stop(true);
    await rm(directory, { recursive: true, force: true });
  }
});
