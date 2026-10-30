// Adapted from https://neobrutalism.dev/r/textarea.json.
import * as React from "react"

import { cn } from "#lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        // Strengthen enabled hints while retaining the disabled treatment.
        "flex min-h-[80px] w-full rounded-base border-[length:var(--border-width)] border-border bg-[var(--surface)] selection:bg-main selection:text-main-foreground px-3 py-2 text-sm font-normal text-foreground placeholder:text-foreground/50 enabled:placeholder:text-foreground/75 enabled:placeholder:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
