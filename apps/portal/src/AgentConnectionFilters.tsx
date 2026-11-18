import { useId, useState } from "react";
import { ClearFiltersButton } from "@ossie/ui/components/clear-filters-button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Input } from "@ossie/ui/components/input";
import { SearchActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import type { Organization } from "./api";
import { agentLabels } from "./AgentConnectionForms";

export const connectionFilters = { q: "", status: "all", agent: "all", organization: "all", sort: "updated", page: 1, pageSize: 25 };
export type ConnectionFilters = typeof connectionFilters;
type Filter = "status" | "agent" | "organization" | "sort";
type Option = { value: string; label: string };
const statuses = [
  { value: "all", label: "Any" }, { value: "awaiting", label: "Awaiting setup" },
  { value: "authorized", label: "Authorized" }, { value: "expired", label: "Expired" },
  { value: "revoked", label: "Revoked" }, { value: "unavailable", label: "Organization unavailable" },
];
const sorts = [{ value: "updated", label: "Recent" }, { value: "name", label: "Name" }];

export function AgentConnectionFilters({ filters, organizations, disabled, update }: {
  filters: ConnectionFilters; organizations: Organization[]; disabled: boolean;
  update: (filter: Partial<ConnectionFilters>) => void;
}) {
  const prefix = useId();
  const [search, setSearch] = useState(filters.q);
  const selects: { key: Filter; label: string; items: Option[] }[] = [
    { key: "status", label: "Status", items: statuses },
    { key: "agent", label: "Agent", items: [{ value: "all", label: "Any" }, ...agentLabels.map(value => ({ value, label: value }))] },
    { key: "organization", label: "Organization", items: [{ value: "all", label: "Any" }, ...organizations.map(org => ({ value: org.id, label: org.name }))] },
    { key: "sort", label: "Sort", items: sorts },
  ];
  const canClear = !!search || (Object.keys(connectionFilters) as (keyof ConnectionFilters)[])
    .some(key => filters[key] !== connectionFilters[key]);
  return <form className="collection-toolbar project-search-controls agent-collection-filters" onSubmit={event => {
    event.preventDefault();
    if (!disabled) update({ q: search.trim(), page: 1 });
  }}>
    <div className="project-search">
      <label htmlFor={prefix + "-search"}>Search connections</label>
      <Input type="search" id={prefix + "-search"} placeholder="Name or agent" value={search} maxLength={120}
        disabled={disabled} onChange={event => setSearch(event.target.value)} />
    </div>
    {selects.map(({ key, label, items }) => {
      const id = prefix + "-" + key;
      return <div key={key} className="collection-select">
        <label htmlFor={id}>{label}</label>
        <Select items={items} value={filters[key]} disabled={disabled}
          onValueChange={value => { if (value !== null) update({ [key]: value, page: 1 }); }}>
          <SelectTrigger id={id}><SelectValue /></SelectTrigger>
          <SelectContent>{items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>;
    })}
    <div className="collection-search-actions">
      <IconButton type="submit" variant="neutral" label="Search" disabled={disabled}><SearchActionIcon /></IconButton>
      {canClear && <ClearFiltersButton disabled={disabled} onClick={() => { setSearch(""); update(connectionFilters); }} />}
    </div>
  </form>;
}
