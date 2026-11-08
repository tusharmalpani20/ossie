import { TriangleAlert } from "lucide-react";
import { demoNavigation, type DemoDraft } from "@ossie/shared";
import { demoFinishNavigationGuidance, demoNavigationRepairGuidance } from "./demo-publication-issue-copy";

/** Navigation can need repair while the structural Draft remains editable. */
export function DemoNavigationIssues({ draft, issues = demoNavigation(draft).issues }: {
  draft: DemoDraft;
  issues?: ReturnType<typeof demoNavigation>["issues"];
}) {
  if (!issues.length) return null;
  return <div className="ossie-alert demo-navigation-issues" role="status">
    <div className="demo-navigation-issues-heading"><TriangleAlert aria-hidden="true" /><strong>Fix before publishing</strong></div>
    <p>This warning is about the whole Demo.</p>
    <ul>{issues.map(issue => {
      const chapter = draft.chapters.find(chapter => chapter.id === issue.chapterId);
      const screen = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === issue.screenId);
      const guide = screen?.overlays.find(guide => guide.id === issue.overlayId);
      return <li key={`${issue.type}:${issue.overlayId ?? issue.chapterId}`}>{issue.type === "missing-start"
        ? `Add a starting screen to chapter “${chapter?.title ?? "Unavailable chapter"}”.`
        : issue.type === "no-reachable-finish" ? demoFinishNavigationGuidance
        : `“${screen?.title ?? "Unavailable Screen"}” · ${guide?.type === "cta" ? "CTA" : "Guide"} “${guide?.title ?? "Unavailable Guide"}” ${issue.type === "terminal-next" ? "has no next screen. Choose another screen or Finish."
          : issue.type === "empty-chapter" ? "links to an empty chapter. Add a screen there or choose another chapter."
          : issue.type === "missing-screen" ? "links to a deleted screen. Choose another screen." : "links to a deleted chapter. Choose another chapter."}`}</li>;
    })}</ul><p>{demoNavigationRepairGuidance}</p>
  </div>;
}
