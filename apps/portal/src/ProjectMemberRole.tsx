import { useRef } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { roleName, type AssignableRole } from "./project-members-types";

const choices = (["member", "admin"] as const).map(value => ({ value, label: roleName(value) }));

export function ProjectMemberRole({ role, label, disabled, onChange }: {
  role: AssignableRole;
  label: string;
  disabled: boolean;
  onChange: (role: AssignableRole, trigger?: HTMLElement) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="project-member-role">
      <Select items={choices} value={role} disabled={disabled}
        onValueChange={next => {
          if (next && next !== role) onChange(next, trigger.current ?? undefined);
        }}>
        <SelectTrigger ref={trigger} aria-label={label}><SelectValue /></SelectTrigger>
        <SelectContent>
          {choices.map(choice => (
            <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
