import { Popover as Primitive } from "@base-ui/react/popover";
import type { ComponentProps } from "react";
import { cn } from "#lib/utils";

const Popover = Primitive.Root;
const PopoverTrigger = Primitive.Trigger;
const PopoverTitle = Primitive.Title;

function PopoverContent({ className, ...props }: ComponentProps<typeof Primitive.Popup>) {
  return <Primitive.Portal>
    <Primitive.Positioner className="isolate z-50" positionMethod="fixed" side="top" sideOffset={6} collisionPadding={12}>
      <Primitive.Popup data-slot="popover-content" className={cn(
        "w-max max-w-[min(18rem,calc(100vw-24px))] max-h-[var(--available-height)] overflow-auto rounded-base border-[length:var(--border-width)] border-border bg-secondary-background px-3 py-2 text-sm text-foreground shadow-shadow",
        className
      )} {...props} />
    </Primitive.Positioner>
  </Primitive.Portal>;
}

export { Popover, PopoverContent, PopoverTitle, PopoverTrigger };
