export type Organization = {
  id: string;
  name: string;
  slug: string;
  role: "admin" | "member";
  internalTheme: string;
  /** Old stored destination/session shapes use the approved theme default until refreshed. */
  internalFontPair?: string;
  publicationTheme: string;
};
export type Session = {
  user: { id: string; name: string; email: string } | null;
  organizations: Organization[];
  activeOrganizationId: string | null;
  features?: { agentConnections: true };
};
export class ApiError extends Error {
  constructor(
    message: string,
    public status = 0,
    public fields: Record<string, string> = {},
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
/** Forms explain validation beside each field; keep other failure context. */
export function formErrorMessage(error: ApiError): string {
  return Object.values(error.fields ?? {}).some(Boolean) &&
    /^Check the highlighted fields?\.$/.test(error.message)
    ? "" : error.message;
}
export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      signal,
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      "The connection ended before we could confirm the result.",
    );
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError("The server response could not be confirmed.");
  }
  if (!response.ok)
    throw new ApiError(
      data.error || "The request failed. Try again.",
      response.status,
      data.fields,
      data,
    );
  return data as T;
}
