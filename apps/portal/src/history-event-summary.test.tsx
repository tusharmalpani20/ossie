import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { HistoryEventSummary } from "./HistoryEventSummary";

test.each([
  ["Step duplicated", "Step duplicated."],
  ["Demo Screen duplicated", "Demo Screen duplicated!"],
  ["Text block added", " Text block added… "],
  ["Header deleted", "Header deleted"],
  ["Section restored", "“Section restored.”"],
])("omit repeated History heading %s", (label, summary) => {
  expect(renderToStaticMarkup(<HistoryEventSummary label={label} summary={summary} />)).toBe("");
});
test.each([
  ["Block moved", "Block moved from position 1 to 3."],
  ["Demo Screen moved", "Screen moved from position 2 to 1."],
  ["Step duplicated", "Step duplicated into another Section."],
  ["Document created", "Created from captured Steps."],
  ["Screenshot attached", "Project Library screenshot attached to a Step; earlier saved states remain unchanged."],
  ["Moved 1–2", "Moved 12."],
  ["Path /a/b", "Path ab."],
  ["Step duplicated", "Step duplicated 🐙."],
  ["Step duplicated", "step duplicated."],
  ["!", "?"],
])("retain meaningful History summary for %s", (label, summary) => {
  const html = renderToStaticMarkup(<HistoryEventSummary label={label} summary={summary} />);
  expect(html).toBe(`<span>${summary}</span>`);
});
