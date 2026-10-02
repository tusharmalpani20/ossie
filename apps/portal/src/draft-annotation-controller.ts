import { DraftScreenshotHistoryController, type ScreenshotHistoryArguments } from "./draft-screenshot-history-controller";
import type { AnnotationHistory, HistoryDirection } from "./draft-session-history";

export class DraftAnnotationController extends DraftScreenshotHistoryController {
  constructor(...args: ScreenshotHistoryArguments) { super("annotation", ...args); }
  inverse(entry: AnnotationHistory, direction: HistoryDirection, latest: string) {
    return this.inverseAnnotation(entry, direction, latest);
  }
}
