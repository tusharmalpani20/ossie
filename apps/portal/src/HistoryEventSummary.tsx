// Only sentence-edge punctuation is cosmetic; punctuation inside positions,
// names or paths can carry information and must remain part of the comparison.
function descriptionText(value: string): string {
  return value.trim().replace(/^\p{P}+|\p{P}+$/gu, "").trim();
}

export function HistoryEventSummary({ label, summary }: { label: string; summary: string }) {
  const heading = descriptionText(label);
  return heading && heading === descriptionText(summary) ? null : <span>{summary}</span>;
}
