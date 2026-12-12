import type { DemoDraft, demoScreenMoveConsequences } from '@ossie/shared';
import { DemoNavigationIssues } from './DemoNavigationIssues';

type Changes = ReturnType<typeof demoScreenMoveConsequences>;

function changedLinks({ before, after, start }: Changes) {
  const previous = new Map(before.destinations.map(action => [action.overlayId, action.targetScreenId]));
  const changed = after.destinations.filter(action => previous.get(action.overlayId) !== action.targetScreenId);
  return { changed, newStart: start.beforeScreenId !== start.afterScreenId };
}

export function moveFeedback(changes: Changes) {
  const { changed, newStart } = changedLinks(changes);
  const { before, after } = changes;
  const messages: string[] = [];
  if (newStart) messages.push('The starting screen changed.');
  if (changed.length) messages.push(`${changed.length} ${changed.length === 1 ? 'link changed.' : 'links changed.'}`);
  if (before.reachableFinish && !after.reachableFinish) messages.push('Viewers can no longer reach Finish.');
  else if (after.issues.some(issue => !before.issues.some(old => old.type === issue.type && old.overlayId === issue.overlayId))) {
    messages.push('Check navigation before publishing.');
  }
  if (messages.length) messages.push('Use Undo to restore the order.');
  return messages.join(' ');
}

/** Pinned destinations stay pinned. A chapter link follows its new first screen. */
export function DemoMoveSummary({ draft, changes }: { draft: DemoDraft; changes: Changes }) {
  const { start, after } = changes;
  const screens = draft.chapters.flatMap(chapter => chapter.screens);
  const names = new Map(screens.map((screen, index) => [screen.id, `${index + 1}. ${screen.title}`]));
  const name = (id: string | null) => id && names.get(id) || 'No screen';
  const { changed, newStart } = changedLinks(changes);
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
