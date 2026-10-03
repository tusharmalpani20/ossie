import { Button } from '@ossie/ui/components/button';
import { Checkbox } from '@ossie/ui/components/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import type { DemoGuideAppearance } from '@ossie/shared';
import type { useDemoGuideAppearance } from './useDemoGuideAppearance';
import { guideBubblePlacements, describeGuideAppearance } from './demo-guide-appearance-description';
export function DemoGuideAppearanceFields({appearance,disabled,connected}:{appearance:ReturnType<typeof useDemoGuideAppearance>;disabled:boolean;connected:boolean}){
  return <section className="demo-guide-appearance-fields" aria-labelledby="demo-guide-appearance-title">
    <h3 id="demo-guide-appearance-title">Guide appearance</h3>
    <p>Saved appearance: {describeGuideAppearance(appearance.current??{placement:'auto',pointerVisible:true})}</p>
    <label id="demo-guide-bubble-placement-label">Bubble placement</label>
    <Select items={guideBubblePlacements} value={appearance.values.placement} disabled={disabled} onValueChange={value=>appearance.edit('placement',value as DemoGuideAppearance['placement'])}>
      <SelectTrigger aria-labelledby="demo-guide-bubble-placement-label" aria-describedby="demo-guide-appearance-help"><SelectValue /></SelectTrigger>
      <SelectContent>{guideBubblePlacements.map(item=><SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
    </Select>
    <label className="demo-guide-pointer-choice"><Checkbox checked={appearance.values.pointerVisible} disabled={disabled} onCheckedChange={value=>appearance.edit('pointerVisible',value===true)} />Show pointer</label>
    <p id="demo-guide-appearance-help">Placement fits within the screenshot. The selected point remains visible for editing.</p>
    {appearance.dirty&&<p role="status">Unsaved local appearance: {describeGuideAppearance(appearance.values)}</p>}
    {appearance.dirty&&!connected&&<p role="status">Offline · Your proposal is retained. Reconnect and review before applying.</p>}
    {(appearance.stale||appearance.needsReview)&&<><p className="form-error" role="alert">Review the current appearance before applying your retained proposal.</p><Button variant="neutral" disabled={disabled||!connected} onClick={appearance.reviewCurrent}>Review current appearance</Button></>}
    {appearance.error&&<p className="form-error" role="alert">{appearance.error}</p>}
    <div className="demo-dialog-actions"><Button disabled={disabled||!connected||!appearance.dirty||appearance.stale||appearance.needsReview} onClick={appearance.apply}>Apply appearance</Button>
      {appearance.dirty&&<Button variant="neutral" onClick={appearance.discard}>Discard proposal</Button>}</div>
  </section>;
}
