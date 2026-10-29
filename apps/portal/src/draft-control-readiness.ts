export type DraftControlReadiness = { checking: boolean; otherBlocked: boolean };

/** A pending receipt check is independent of connected/saved/action blockers. */
export function draftControlReadinessMessage(control: "cover" | "icon" | "metadata", readiness?: DraftControlReadiness) {
  const fallback = "Wait until the Draft is connected and saved and other actions are complete.";
  if (!readiness?.checking) return fallback;
  const checking = `Checking whether ${control} changes are available.`;
  return readiness.otherBlocked ? `${checking} ${fallback}` : checking;
}
