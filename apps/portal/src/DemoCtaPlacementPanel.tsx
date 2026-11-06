import { DemoCtaOverlapNotice } from "./DemoCtaOverlapNotice";
import type { DemoCta } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowRight, X } from "lucide-react";

export function DemoCtaPlacementPanel({ rect, disabled, onReview, onCancel, editingTitle, embedded = false, kind = "CTA", overlaps = [] }: {
  overlaps?: readonly DemoCta[];
  embedded?: boolean; kind?: "CTA" | "Highlight" | "Text note"; rect: DemoCta["rect"]; editingTitle?:string; disabled: boolean; onReview: () => void; onCancel: () => void;
}) {
  return <section className={embedded ? "demo-position-proposal" : "demo-placement-toolbar"} aria-label={`${kind} position`}><div><h2>{editingTitle?`Edit ${editingTitle}`:`Place a ${kind}`}</h2>
    <p>Drag the area or resize its corners. Continue to {kind === "Highlight" ? "edit its name and appearance" : "edit its settings"}.</p></div>
    <div className="sr-only"><strong>Proposed rectangle · {editingTitle?"Not saved":"Not added"}</strong>
      <p>X {(rect.x*100).toFixed(1)}% · Y {(rect.y*100).toFixed(1)}% · Width {(rect.width*100).toFixed(1)}% · Height {(rect.height*100).toFixed(1)}%</p></div>
    {kind === "CTA" && <DemoCtaOverlapNotice overlaps={overlaps} />}
    <p className="sr-only">Use the stage keyboard controls to move or resize. Enter reviews this {kind}. Escape cancels this proposal.</p>
    {disabled && <p className="content-note" role="status">Load the screenshot and reconnect to the current Draft before reviewing.{kind === "Text note" && " Your rectangle proposal is retained."}</p>}
    <div className="demo-placement-actions"><IconButton label="Cancel position change" variant="neutral" onClick={onCancel}><X /></IconButton>
      <IconButton label={`Continue editing ${kind}`} disabled={disabled} onClick={onReview}><ArrowRight /></IconButton></div>
  </section>;
}
