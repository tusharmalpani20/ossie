import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import { isPublicRoutableHost } from "@better-auth/core/utils/host";
import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import { checkServerIdentity } from "node:tls";

async function withAbort<T>(promise: Promise<T>, signal: AbortSignal) {
  signal.throwIfAborted();
  let cancel: () => void = () => {};
  try {
    const aborted = new Promise<never>((_resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
    });
    return await Promise.race([promise, aborted]);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export const fetchCimdMetadata: ClientMetadataResourceFetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || !isPublicRoutableHost(hostname) ||
    !["GET", "HEAD"].includes(request.method)) throw new Error("The client metadata endpoint is unavailable.");
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(4500)]);
  const addresses = await withAbort(lookup(hostname, { all: true, verbatim: true }), signal);
  if (!addresses.length || addresses.some(({ address }) => !isIP(address) || !isPublicRoutableHost(address))) {
    throw new Error("The client metadata endpoint is unavailable.");
  }
  signal.throwIfAborted();
  return fetchPinnedCimdResponse(request, url, addresses[0].address, signal);
};

/** Dial the already-validated address directly and verify the original HTTPS identity. */
export function fetchPinnedCimdResponse(
  request: Request, url: URL, address: string, signal: AbortSignal, ca?: string,
): Promise<Response> {
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const headers = new Headers(request.headers);
  headers.set("Host", url.host);
  return new Promise((resolve, reject) => {
    const outgoing = httpsRequest({
      hostname: address, port: url.port || 443, path: url.pathname + url.search,
      method: request.method, headers: Object.fromEntries(headers), agent: false, signal, ca,
      servername: hostname, rejectUnauthorized: true,
      checkServerIdentity: (_name, certificate) => checkServerIdentity(hostname, certificate),
    }, incoming => {
      const status = incoming.statusCode ?? 500;
      if (status >= 300 && status < 400 && status !== 304) {
        incoming.destroy();
        reject(new Error("The metadata endpoint redirected the request."));
        return;
      }
      const responseHeaders = new Headers();
      for (const [key, value] of Object.entries(incoming.headers)) {
        if (Array.isArray(value)) for (const item of value) responseHeaders.append(key, item);
        else if (value !== undefined) responseHeaders.set(key, value);
      }
      try {
        const empty = request.method === "HEAD" || [204, 205, 304].includes(status);
        if (empty) incoming.resume();
        // Node and DOM declarations describe the same Web stream differently.
        const body = empty ? null : Readable.toWeb(incoming) as unknown as ReadableStream<Uint8Array>;
        resolve(new Response(body, { status, headers: responseHeaders }));
      } catch (error) {
        incoming.destroy();
        reject(error);
      }
    });
    outgoing.once("error", reject);
    outgoing.end();
  });
}
