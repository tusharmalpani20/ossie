import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";
import { InvitationCollection } from "./InvitationCollection";

const empty: ComponentProps<typeof InvitationCollection> = {
  result: { invitations: [], total: 0, totalAll: 0, page: 1, pageSize: 50 },
  loading: false, stale: false, error: "", busy: false, unknown: false,
  q: "", draft: "", filterRole: "all", status: "all", sort: "newest", query: "", focusVersion: 0,
  onDraft: () => {}, onRetry: () => {}, updateQuery: () => {}, onPage: () => {}, onPageSize: () => {}, openRevoke: () => {},
};

test.each([false, true])("zero-result invitations retain page size and disabled navigation (filtered=%s)", filtered => {
  const html = renderToStaticMarkup(<InvitationCollection {...empty}
    q={filtered ? "no-match" : ""} draft={filtered ? "no-match" : ""}
    result={{ ...empty.result!, totalAll: filtered ? 30 : 0 }} />);
  expect(html).toContain(filtered ? "No matching invitations" : "No invitation links yet");
  expect(html).toContain('aria-label="Result pages"');
  expect(html).toContain('id="invitation-results-heading" tabindex="-1" class="invitation-results-heading sr-only"');
  expect(html).toContain("Showing 0–0 of 0");
  expect(html).toContain("Page 1 of 1");
  expect(html).toContain("Per page");
  expect(html).toContain('<form class="invitation-filters"');
  expect(html.match(/<button[^>]*aria-label="Search"[^>]*>/)?.[0]).toContain('type="submit"');
  expect(html).toContain('value="50"');
  expect(html.match(/<button[^>]*aria-label="Previous"[^>]*>/)?.[0]).toContain("disabled");
  expect(html.match(/<button[^>]*aria-label="Next"[^>]*>/)?.[0]).toContain("disabled");
});

test("initial invitation loading never invents a zero count or pager", () => {
  const html = renderToStaticMarkup(<InvitationCollection {...empty} result={null} loading />);
  expect(html).toContain("Loading invitations");
  expect(html).not.toContain('aria-label="Result pages"');
  expect(html).not.toContain("Showing 0–0");
});
