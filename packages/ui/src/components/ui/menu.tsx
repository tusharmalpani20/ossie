// Adapted from https://neobrutalism.dev/r/dropdown-menu.json (Base UI).
// Keep only the action-menu parts currently used; keyboard/typeahead/focus belong
// to the installed Base UI implementation rather than a parallel local handler.
import * as React from "react";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { cn } from "#lib/utils";

export function Menu(props: React.ComponentProps<typeof MenuPrimitive.Root>) {
  return <MenuPrimitive.Root {...props} />;
}
export function MenuTrigger(props: React.ComponentProps<typeof MenuPrimitive.Trigger>) {
  return <MenuPrimitive.Trigger data-slot="menu-trigger" {...props} />;
}
export function MenuContent({ className, align = "start", alignOffset = 0, side = "bottom", sideOffset = 8, ...props }:
  React.ComponentProps<typeof MenuPrimitive.Popup> & Pick<React.ComponentProps<typeof MenuPrimitive.Positioner>, "align" | "alignOffset" | "side" | "sideOffset">) {
  return <MenuPrimitive.Portal>
    <MenuPrimitive.Positioner className="isolate z-50 outline-none" align={align} alignOffset={alignOffset} side={side} sideOffset={sideOffset} collisionPadding={12}>
      <MenuPrimitive.Popup data-slot="menu-content" className={cn(
        "min-w-48 max-w-[calc(100vw-24px)] max-h-[var(--available-height)] overflow-y-auto rounded-base border-[length:var(--border-width)] border-border bg-background p-1 font-base text-foreground shadow-shadow outline-none origin-(--transform-origin)",
        className,
      )} {...props} />
    </MenuPrimitive.Positioner>
  </MenuPrimitive.Portal>;
}
export function MenuItem({ className, variant = "default", ...props }:
  React.ComponentProps<typeof MenuPrimitive.Item> & { variant?: "default" | "danger" }) {
  return <MenuPrimitive.Item data-slot="menu-item" className={cn(
    "relative flex min-h-11 cursor-default select-none items-center gap-2 rounded-base border-[length:var(--border-width)] border-transparent px-3 py-2 text-sm font-base whitespace-normal outline-none transition-colors data-highlighted:bg-main data-highlighted:text-main-foreground data-highlighted:border-border data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    variant === "danger" && "text-error data-highlighted:bg-error data-highlighted:text-error-foreground",
    className,
  )} {...props} />;
}
export function MenuGroup(props: React.ComponentProps<typeof MenuPrimitive.Group>) {
  return <MenuPrimitive.Group data-slot="menu-group" {...props} />;
}
/** Group labels must be children of MenuGroup, following the Base UI contract. */
export function MenuLabel({ className, ...props }: React.ComponentProps<typeof MenuPrimitive.GroupLabel>) {
  return <MenuPrimitive.GroupLabel data-slot="menu-label" className={cn("px-3 py-2 text-sm font-heading", className)} {...props} />;
}
export function MenuSeparator({ className, ...props }: React.ComponentProps<typeof MenuPrimitive.Separator>) {
  return <MenuPrimitive.Separator data-slot="menu-separator" className={cn("my-1 h-0.5 bg-border", className)} {...props} />;
}
