import type { DemoDraft, demoScreenMoveConsequences } from '@ossie/shared';
import { DemoNavigationIssues } from './DemoNavigationIssues';

type Changes = ReturnType<typeof demoScreenMoveConsequences>;

/** Pinned destinations stay pinned. A chapter link follows its new first screen. */
export function DemoMoveSummary({ draft, changes }: { draft: DemoDraft; changes: Changes }) {
  const { start, before, after } = changes;
  const screens = draft.chapters.flatMap(chapter => chapter.screens);
  const names = new Map(screens.map((screen, index) => [screen.id, `${index + 1}. ${screen.title}`]));
  const name = (id: string | null) => id && names.get(id) || 'No screen';
  const previous = new Map(before.destinations.map(action => [action.overlayId, action.targetScreenId]));
  const changed = after.destinations.filter(action => previous.get(action.overlayId) !== action.targetScreenId);
  const newStart = start.beforeScreenId !== start.afterScreenId;
  if (!changed.length && !newStart && !after.issues.length) return null;
  return <>
    {newStart && <p>Starts with {name(start.afterScreenId)}</p>}
    {!!changed.length && <details className="demo-move-links">
      <summary>{changed.length} {changed.length === 1 ? 'link changes' : 'links change'}</summary>
      <ul>{changed.map(action => <li key={action.overlayId}>
        <strong>{name(action.screenId)}</strong>
        <div>{action.destination.type === 'chapter' ? 'Chapter' : 'Next'} → {name(action.targetScreenId)}</div>
      </li>)}</ul>
    </details>}
    <DemoNavigationIssues draft={draft} issues={after.issues} />
  </>;
}
