export type {
  DocumentHistoryContext,
  DocumentHistoryEvent,
  DocumentHistoryList,
  DocumentHistoryActor,
  DocumentHistoryActors,
  DocumentHistoryDetail,
  DocumentHistoryType,
} from "@ossie/shared";
export { DOCUMENT_HISTORY_FILTERS } from "@ossie/shared";
export function historyTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "long",
  }).format(new Date(value));
}
