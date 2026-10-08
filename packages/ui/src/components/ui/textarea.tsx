// Adapted from https://neobrutalism.dev/r/textarea.json.
import * as React from "react"

import { cn } from "#lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[80px] w-full rounded-base border-[length:var(--border-width)] border-border bg-[var(--surface)] selection:bg-main selection:text-main-foreground px-3 py-2 text-sm font-normal text-foreground placeholder:text-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:border-red-500",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
