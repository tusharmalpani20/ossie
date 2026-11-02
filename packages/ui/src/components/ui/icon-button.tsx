import type { ComponentProps } from 'react';
import { cn } from '#lib/utils';
import { Button } from './button';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

/** Keep the tooltip target steady while the actual button retains its press effect. */
export function IconButton({ label, children, className, ...props }: Omit<ComponentProps<typeof Button>, 'aria-label' | 'title'> & { label: string }) {
  return <Tooltip><TooltipTrigger delay={250} render={<span className={cn('inline-flex size-11 shrink-0 align-middle', className)} />}>
    <Button size="icon" {...props} className="size-full" aria-label={label}>{children}</Button>
  </TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>;
}
