import { DraftScreenshotHistoryController, type ScreenshotHistoryArguments } from "./draft-screenshot-history-controller";
import type { RemovalHistory, HistoryDirection } from "./draft-session-history";

export class DraftRemovalController extends DraftScreenshotHistoryController {
  constructor(...args: ScreenshotHistoryArguments) { super("removal", ...args); }
  inverse(entry: RemovalHistory, direction: HistoryDirection, latest: string) {
    return this.inverseRemoval(entry, direction, latest);
  }
}
