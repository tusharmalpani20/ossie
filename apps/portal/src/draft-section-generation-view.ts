import type { StructureView } from "./draft-structure-controller";
type SectionController = { view: StructureView; destroy(): void };

/** Section outcome state belongs to its original room during generation changes. */
export function sectionGenerationView(controller: SectionController | undefined, fallback: StructureView, retire = false): StructureView {
  // A pending/unknown operation owns its original UUID until exact recovery;
  // retiring its room must not erase that outcome or the global Check action.
  if (retire && controller && !controller.view.pending && !controller.view.unknown)
    controller.destroy();
  return { ...(controller?.view ?? fallback) };
}
