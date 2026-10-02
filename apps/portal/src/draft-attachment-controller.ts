import { DraftScreenshotHistoryController, type ScreenshotHistoryArguments } from "./draft-screenshot-history-controller";
import type { AttachmentHistory, HistoryDirection } from "./draft-session-history";
export class DraftAttachmentController extends DraftScreenshotHistoryController {
  constructor(...args: ScreenshotHistoryArguments) { super("attachment", ...args); }
  inverse(entry: AttachmentHistory, direction: HistoryDirection, latest: string) { return this.inverseAttachment(entry, direction, latest); }
}
