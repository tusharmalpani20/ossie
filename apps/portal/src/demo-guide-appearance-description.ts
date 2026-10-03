import type { DemoGuideAppearance } from '@ossie/shared';

export const guideBubblePlacements = [
  { value: 'auto', label: 'Automatic' },
  { value: 'top', label: 'Above' },
  { value: 'right', label: 'Right' },
  { value: 'bottom', label: 'Below' },
  { value: 'left', label: 'Left' },
];

export function describeGuideAppearance(value: DemoGuideAppearance) {
  const placement = guideBubblePlacements.find(item => item.value === value.placement)?.label ?? 'Automatic';
  return `${placement} · Pointer ${value.pointerVisible ? 'shown' : 'hidden'}`;
}
