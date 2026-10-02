import { DraftScreenshotHistoryController, type ScreenshotHistoryArguments } from "./draft-screenshot-history-controller";
import type { ReplacementHistory, HistoryDirection } from "./draft-session-history";

export class DraftReplacementController extends DraftScreenshotHistoryController {
  constructor(...args: ScreenshotHistoryArguments) { super("replacement", ...args); }
  inverse(entry: ReplacementHistory, direction: HistoryDirection, latest: string) {
    return this.inverseReplacement(entry, direction, latest);
  }
}
