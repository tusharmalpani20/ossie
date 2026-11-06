import { Button } from '@ossie/ui/components/button';
import { Checkbox } from '@ossie/ui/components/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import type { DemoGuideAppearance } from '@ossie/shared';
import type { useDemoGuideAppearance } from './useDemoGuideAppearance';
import { guideBubblePlacements } from './demo-guide-appearance-description';
export function DemoGuideAppearanceFields({appearance,disabled,connected}:{appearance:ReturnType<typeof useDemoGuideAppearance>;disabled:boolean;connected:boolean}){
  return <section className="demo-guide-appearance-fields" aria-labelledby="demo-guide-appearance-title">
    <h3 id="demo-guide-appearance-title" className="sr-only">Appearance</h3>
    <label id="demo-guide-bubble-placement-label">Bubble position</label>
    <Select items={guideBubblePlacements} value={appearance.values.placement} disabled={disabled} onValueChange={value=>appearance.edit('placement',value as DemoGuideAppearance['placement'])}>
      <SelectTrigger aria-labelledby="demo-guide-bubble-placement-label" aria-describedby="demo-guide-appearance-help"><SelectValue /></SelectTrigger>
      <SelectContent>{guideBubblePlacements.map(item=><SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
    </Select>
    <label className="demo-guide-pointer-choice"><Checkbox checked={appearance.values.pointerVisible} disabled={disabled} onCheckedChange={value=>appearance.edit('pointerVisible',value===true)} />Show connector line</label>
    <p id="demo-guide-appearance-help">Automatic keeps the bubble near its target and inside the screenshot.</p>
    {appearance.dirty&&<p role="status">Unsaved changes</p>}
    {appearance.dirty&&!connected&&<p role="status">Offline. Your changes are kept here. Reconnect, then review again.</p>}
    {(appearance.stale||appearance.needsReview)&&<><p className="form-error" role="alert">The appearance changed while you were editing. Review it again before saving.</p><Button variant="neutral" disabled={disabled||!connected} onClick={appearance.reviewCurrent}>Review appearance</Button></>}
    {appearance.error&&<p className="form-error" role="alert">{appearance.error}</p>}
    {appearance.dirty&&<div className="demo-dialog-actions">
      <Button variant="neutral" onClick={appearance.discard}>Cancel</Button>
      <Button disabled={disabled||!connected||appearance.stale||appearance.needsReview} onClick={appearance.apply}>Save appearance</Button>
    </div>}
  </section>;
}
