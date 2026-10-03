import { Button } from "@ossie/ui/components/button";
import type { GuidePoint } from "./demo-guide-position";

export function DemoGuidePlacementPanel({ point, disabled, onReview, onCancel }: {
  point: GuidePoint; disabled: boolean; onReview: () => void; onCancel: () => void;
}) {
  return <section className="workspace-card demo-inspector"><h2>Place a Guide</h2>
    <p>Choose a point on the screenshot, or start at the center with the keyboard.</p>
    <div className="demo-reviewed-gap"><strong>Proposed point · Not added</strong>
      <p>X {(point.x * 100).toFixed(1)}% · Y {(point.y * 100).toFixed(1)}%</p></div>
    <p>Arrow keys move by 1%. Shift + Arrow moves by 0.1%.</p>
    <p>Enter reviews this Guide. Escape cancels placement.</p>
    {disabled && <p className="content-note" role="status">Reconnect and confirm the current Draft before reviewing this Guide.</p>}
    <div className="demo-dialog-actions"><Button variant="neutral" onClick={onCancel}>Cancel placement</Button>
      <Button disabled={disabled} onClick={onReview}>Review Guide</Button></div>
  </section>;
}
