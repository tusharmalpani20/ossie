import type { ComponentProps } from 'react';
import { IconButton } from './icon-button';

/** One original arrow treatment for every collection's paging actions. */
export function PageDirectionButton({ direction, ...props }: Omit<ComponentProps<typeof IconButton>, 'label' | 'children'> & { direction: 'previous' | 'next' }) {
  return <IconButton variant="neutral" {...props} label={direction === 'previous' ? 'Previous' : 'Next'}>
    <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
      <path d={direction === 'previous' ? 'm14 5-7 7 7 7M7 12h13' : 'm10 5 7 7-7 7M17 12H4'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </IconButton>;
}
