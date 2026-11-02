import type { ComponentProps } from 'react';
import { IconButton } from './icon-button';

/** A shared, original eraser mark for clearing collection searches and filters. */
export function ClearFiltersButton({ label = 'Clear filters', ...props }: Omit<ComponentProps<typeof IconButton>, 'children' | 'label'> & { label?: string }) {
  return <IconButton type="button" variant="neutral" {...props} label={label}>
    <svg viewBox="0 0 24 24" fill="none" style={{ width: 20, height: 20 }} aria-hidden="true" focusable="false">
      <path d="m14 3 7 7-10 10H6l-4-4zM9 8l7 7M11 20h11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </IconButton>;
}
