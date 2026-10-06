import type { DemoCta } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";

export function DemoCtaPlacementPanel({ rect, disabled, onReview, onCancel }: {
  rect: DemoCta["rect"]; disabled: boolean; onReview: () => void; onCancel: () => void;
}) {
  return <section className="workspace-card demo-inspector"><h2>Place a CTA</h2>
    <p>Move and resize the proposed button on the screenshot before reviewing its content and action.</p>
    <div className="demo-reviewed-gap"><strong>Proposed rectangle · Not added</strong>
      <p>X {(rect.x*100).toFixed(1)}% · Y {(rect.y*100).toFixed(1)}% · Width {(rect.width*100).toFixed(1)}% · Height {(rect.height*100).toFixed(1)}%</p></div>
    <p>Use the stage keyboard controls to move or resize. Enter reviews this CTA. Escape cancels placement.</p>
    {disabled && <p className="content-note" role="status">Load the screenshot and reconnect to the current Draft before reviewing.</p>}
    <div className="demo-dialog-actions"><Button variant="neutral" onClick={onCancel}>Cancel placement</Button>
      <Button disabled={disabled} onClick={onReview}>Review CTA</Button></div>
  </section>;
}
