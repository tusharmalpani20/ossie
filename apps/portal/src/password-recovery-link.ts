/** Accept only account-entry destinations; never turn recovery into an open redirect. */
export function recoveryReturnPath(value: string | null): string {
  if (value && /^(?:\/signin(?:\?[^#]*)?|\/invitations\/[A-Za-z0-9_-]{43}|\/extension\/connect(?:\?[^#]*)?)$/.test(value)
    && !/[\\\r\n]/.test(value)) return value;
  return "/signin";
}

export function resetLinkToken(hash: string): string {
  const token = new URLSearchParams(hash.slice(1)).get("token") ?? "";
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
}
