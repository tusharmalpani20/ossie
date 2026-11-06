import { IconButton } from '@ossie/ui/components/icon-button';
import { ArrowLeft, RefreshCw, Save } from 'lucide-react';
import { Checkbox } from '@ossie/ui/components/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import type { DemoGuideAppearance } from '@ossie/shared';
import type { useDemoGuideAppearance } from './useDemoGuideAppearance';
import { guideBubblePlacements } from './demo-guide-appearance-description';
export function DemoGuideAppearanceFields({appearance,disabled,connected}:{appearance:ReturnType<typeof useDemoGuideAppearance>;disabled:boolean;connected:boolean}){
  return <section className="demo-guide-appearance-fields" aria-labelledby="demo-guide-bubble-placement-label">
    <label id="demo-guide-bubble-placement-label">Bubble position</label>
    <Select items={guideBubblePlacements} value={appearance.values.placement} disabled={disabled} onValueChange={value=>appearance.edit('placement',value as DemoGuideAppearance['placement'])}>
      <SelectTrigger aria-labelledby="demo-guide-bubble-placement-label"><SelectValue /></SelectTrigger>
      <SelectContent>{guideBubblePlacements.map(item=><SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
    </Select>
    <label className="demo-guide-pointer-choice"><Checkbox checked={appearance.values.pointerVisible} disabled={disabled} onCheckedChange={value=>appearance.edit('pointerVisible',value===true)} />Show connector line</label>
    {appearance.dirty&&<p role="status">Unsaved changes</p>}
    {appearance.dirty&&!connected&&<p role="status">Offline. Your changes are kept here. Reconnect, then review again.</p>}
    {(appearance.stale||appearance.needsReview)&&<><p className="form-error" role="alert">The appearance changed while you were editing. Review it again before saving.</p><IconButton label="Refresh bubble settings" variant="neutral" disabled={disabled||!connected} onClick={appearance.reviewCurrent}><RefreshCw /></IconButton></>}
    {appearance.error&&<p className="form-error" role="alert">{appearance.error}</p>}
    {appearance.dirty&&<div className="demo-dialog-actions">
      <IconButton label="Cancel" variant="neutral" onClick={appearance.discard}><ArrowLeft /></IconButton>
      <IconButton label="Save bubble settings" disabled={disabled||!connected||appearance.stale||appearance.needsReview} onClick={appearance.apply}><Save /></IconButton>
    </div>}
  </section>;
}
