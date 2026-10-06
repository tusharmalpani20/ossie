import { demoNavigation, type DemoDraft } from "@ossie/shared";

/** Navigation can need repair while the structural Draft remains editable. */
export function DemoNavigationIssues({ draft, issues = demoNavigation(draft).issues }: {
  draft: DemoDraft;
  issues?: ReturnType<typeof demoNavigation>["issues"];
}) {
  if (!issues.length) return null;
  return <div className="form-error demo-navigation-issues" role="status"><strong>Navigation needs repair</strong>
    <ul>{issues.map(issue => {
      const chapter = draft.chapters.find(chapter => chapter.id === issue.chapterId);
      const screen = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === issue.screenId);
      const guide = screen?.overlays.find(guide => guide.id === issue.overlayId);
      return <li key={`${issue.type}:${issue.overlayId ?? issue.chapterId}`}>{issue.type === "missing-start"
        ? `“${chapter?.title ?? "Unavailable Chapter"}” has no start Screen.`
        : issue.type === "no-reachable-finish" ? "No Finish can be reached from the Demo start. Repair the Guide destinations."
        : `“${screen?.title ?? "Unavailable Screen"}” · ${guide?.type === "cta" ? "CTA" : "Guide"} “${guide?.title ?? "Unavailable Guide"}” ${issue.type === "terminal-next" ? "has no Next Screen."
          : issue.type === "empty-chapter" ? "points to a Chapter with no Screens."
          : issue.type === "missing-screen" ? "points to an unavailable Screen." : "points to an unavailable Chapter."}`}</li>;
    })}</ul><p>The Draft is retained. Add or move Screens, or change a Guide destination, to repair its navigation.</p>
  </div>;
}
