export function normalizeInstanceOrigin(input: string) {
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error("Enter a complete HTTPS instance URL."); }
  if (url.username || url.password) throw new Error("Remove the username and password from this URL.");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error("Use HTTPS. HTTP is allowed only for a localhost development instance.");
  }
  if (!url.hostname || (!loopback && !url.hostname.includes(".") && !url.hostname.startsWith("["))) {
    throw new Error("Enter a complete instance hostname.");
  }
  if (!url.hostname.startsWith("[") && !url.hostname.split(".").every(part => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(part))) {
    throw new Error("Enter a valid instance hostname.");
  }
  return { origin: url.origin, removedPath: url.pathname !== "/" || !!url.search || !!url.hash };
}
export function instanceHostPermission(origin: string) {
  const url = new URL(origin);
  // Chrome match patterns cannot restrict a port; requests still use the saved exact origin.
  return `${url.protocol}//${url.hostname}/*`;
}
