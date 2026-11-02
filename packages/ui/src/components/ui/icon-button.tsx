import type { ComponentProps } from 'react';
import { Button } from './button';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

/** Keep the visible tooltip and screen-reader name aligned for icon actions. */
export function IconButton({ label, children, ...props }: Omit<ComponentProps<typeof Button>, 'aria-label' | 'title'> & { label: string }) {
  return <Tooltip><TooltipTrigger delay={250} render={<Button size="icon" {...props} aria-label={label} />}>{children}</TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>;
}
