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
        : `“${screen?.title ?? "Unavailable Screen"}” · Guide “${guide?.title ?? "Unavailable Guide"}” has no Next Screen.`}</li>;
    })}</ul><p>The Draft is retained. Move a Screen or add a Screen to repair its navigation.</p>
  </div>;
}
