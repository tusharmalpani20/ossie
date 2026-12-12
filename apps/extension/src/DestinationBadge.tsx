import { LayoutGrid, Users } from "lucide-react";

export function DestinationBadge({ kind, name }: {
  kind: "organization" | "project";
  name?: string;
}) {
  const Icon = kind === "organization" ? Users : LayoutGrid;
  const initials = name?.trim().split(/\s+/).slice(0, 2)
    .map(word => Array.from(word)[0]).join("").toUpperCase();
  return (
    <span className="destination-badge" data-kind={kind} aria-hidden="true">
      {initials || <Icon />}
    </span>
  );
}
