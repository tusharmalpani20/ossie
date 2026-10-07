import type { DraftSessionHistory, HistoryDirection } from './draft-session-history';
import type { DraftMoveController } from './draft-move-controller';
type Run = Parameters<DraftSessionHistory['run']>;
type Inverse<Index extends keyof Run> = { inverse: NonNullable<Run[Index]> };
type Room = { history: DraftSessionHistory; moves: DraftMoveController;
  texts: Inverse<2>;
  annotations: Inverse<5>;
  replacements: Inverse<6>;
  removals: Inverse<7>;
  attachments: Inverse<8>;
  redactions: Inverse<9>;
  steps: Inverse<10>;
  callouts: Inverse<11>;
  headers: Inverse<12>;
  dividers: Inverse<13>;
  gifs: Inverse<14>;
  demoScreens: Inverse<15>;
  demoChapters: Inverse<16>;
  demoScreenMoves: Inverse<17>;
  demoChapterMoves: Inverse<18>;
  demoGuideDestinations: Inverse<19>;
  demoGuides: Inverse<20>;
  demoScreenReplacements: Inverse<21>;
  demoCtas: Inverse<22>;
  demoCtaSaves: Inverse<23>;
  demoHighlights: Inverse<24>;
  demoHighlightSaves: Inverse<25>;
  demoTextNotes: Inverse<26>;
  demoTextNoteSaves: Inverse<27>;
  captureBatches: Inverse<28>;
  demoScreenCrops: Inverse<29>;
};
/** Keep semantic inverse callback order in one place, separate from room lifecycle. */
export function runDraftSemanticHistory(room: Room, direction: HistoryDirection,
  sectionMove: NonNullable<Run[3]>, sectionLifecycle: NonNullable<Run[4]>) {
  return room.history.run(
          direction,
          (entry, direction, latest) =>
            room.moves.move(
              {
                blockId: entry.blockId,
                source: direction === "undo" ? entry.after : entry.before,
                destination: direction === "undo" ? entry.before : entry.after,
              },
              latest,
            ),
          (entry, direction, latest) =>
            room.texts.inverse(entry, direction, latest),
          sectionMove,
          sectionLifecycle,
          (entry, direction, latest) => room.annotations.inverse(entry, direction, latest),
          (entry, direction, latest) => room.replacements.inverse(entry, direction, latest),
          (entry, direction, latest) => room.removals.inverse(entry, direction, latest),
          (entry, direction, latest) => room.attachments.inverse(entry, direction, latest),
          (entry, direction, latest) => room.redactions.inverse(entry, direction, latest),
          (entry, direction, latest) => room.steps.inverse(entry, direction, latest),
          (entry, direction, latest) => room.callouts.inverse(entry, direction, latest),
          (entry, direction, latest) => room.headers.inverse(entry, direction, latest),
          (entry, direction, latest) => room.dividers.inverse(entry, direction, latest),
          (entry, direction, latest) => room.gifs.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoScreens.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoChapters.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoScreenMoves.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoChapterMoves.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoGuideDestinations.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoGuides.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoScreenReplacements.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoCtas.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoCtaSaves.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoHighlights.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoHighlightSaves.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoTextNotes.inverse(entry, direction, latest),
          (entry, direction, latest) => room.demoTextNoteSaves.inverse(entry, direction, latest),
          (source, direction, latest) => room.captureBatches.inverse(source, direction, latest),
          (entry, direction, latest) => room.demoScreenCrops.inverse(entry, direction, latest),
        );
}
