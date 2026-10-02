import { DraftScreenshotHistoryController, type ScreenshotHistoryArguments } from "./draft-screenshot-history-controller";
import type { RedactionHistory, HistoryDirection } from "./draft-session-history";
export class DraftRedactionController extends DraftScreenshotHistoryController {
  constructor(...args: ScreenshotHistoryArguments) { super("redaction", ...args); }
  inverse(entry: RedactionHistory, direction: HistoryDirection, latest: string) { return this.inverseRedaction(entry, direction, latest); }
}
