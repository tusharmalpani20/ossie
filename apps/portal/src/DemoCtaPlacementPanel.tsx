import { DemoCtaOverlapNotice } from "./DemoCtaOverlapNotice";
import type { DemoCta } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";

export function DemoCtaPlacementPanel({ rect, disabled, onReview, onCancel, editingTitle, embedded = false, kind = "CTA", overlaps = [] }: {
  overlaps?: readonly DemoCta[];
  embedded?: boolean; kind?: "CTA" | "Highlight" | "Text note"; rect: DemoCta["rect"]; editingTitle?:string; disabled: boolean; onReview: () => void; onCancel: () => void;
}) {
  return <section className={embedded ? "demo-position-proposal" : "workspace-card demo-inspector"}><h2>{editingTitle?`Edit ${editingTitle}`:`Place a ${kind}`}</h2>
    <p>{kind === "CTA" ? "Move and resize the proposed button on the screenshot before reviewing its style and action." : kind === "Highlight" ? "Move and resize the proposed Highlight on the screenshot before reviewing its name, tooltip, and appearance." : editingTitle ? "Move and resize the proposed Text note position on the screenshot. Its name and rich body autosave separately." : "Move and resize the proposed Text note on the screenshot before reviewing its name and source position. Its body starts empty."}</p>
    <div className="demo-reviewed-gap"><strong>Proposed rectangle · {editingTitle?"Not saved":"Not added"}</strong>
      <p>X {(rect.x*100).toFixed(1)}% · Y {(rect.y*100).toFixed(1)}% · Width {(rect.width*100).toFixed(1)}% · Height {(rect.height*100).toFixed(1)}%</p></div>
    {kind === "CTA" && <DemoCtaOverlapNotice overlaps={overlaps} />}
    <p>Use the stage keyboard controls to move or resize. Enter reviews this {kind}. Escape cancels this proposal.</p>
    {disabled && <p className="content-note" role="status">Load the screenshot and reconnect to the current Draft before reviewing.{kind === "Text note" && " Your rectangle proposal is retained."}</p>}
    <div className="demo-dialog-actions"><Button variant="neutral" onClick={onCancel}>{editingTitle ? kind === "Text note" ? "Cancel position" : "Cancel editing" : "Cancel placement"}</Button>
      <Button disabled={disabled} onClick={onReview}>{editingTitle && kind === "Text note" ? "Review position" : `Review ${kind}`}</Button></div>
  </section>;
}
