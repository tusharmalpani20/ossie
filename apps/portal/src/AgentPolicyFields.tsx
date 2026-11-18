import { useId } from "react";
import { Button } from "@ossie/ui/components/button";
import { Checkbox } from "@ossie/ui/components/checkbox";
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import type { Project } from "./projects-api";
import { capabilities, capabilityLabels, defaultConnectionPolicy, toolIds, toolPolicies, permitsProjectTool, type ConnectionPolicy } from "@ossie/mcp/policy";

export type ProjectDirectory = ReturnType<typeof import("./use-agent-projects").useAgentProjects>;
const accessLabels = { read: "Read", change: "Change", share: "Public sharing" };
const toggled = <T,>(list: readonly T[], item: T, enabled: boolean) =>
  enabled ? [...list.filter(value => value !== item), item] : list.filter(value => value !== item);

const guideTools = ["get_connection_info", "list_projects", "search", "fetch", "list_publications"] as const;
const presets: { label: string; access?: Pick<ConnectionPolicy, "tools" | "capabilities"> }[] = [
  { label: "Full access" },
  { label: "Read guides", access: { tools: guideTools, capabilities: ["connection:read", "content:read"] } },
  { label: "Draft authoring", access: {
    tools: [...guideTools, "create_draft", "update_document_block", "update_demo_screen", "get_operation_status"],
    capabilities: ["connection:read", "content:read", "draft:read", "draft:write"],
  } },
];

export const projectRole = (role: Project["role"]) => ({
  admin: "Organization Admin", owner: "Project Owner", member: "Project Member",
})[role];
export const projectIncluded = (policy: ConnectionPolicy, id: string) =>
  policy.projects.mode === "all" || policy.projects.projectIds.includes(id);

export function AgentProjectStatus({ directory }: { directory: ProjectDirectory }) {
  if (directory.error) return <div className="ossie-alert" role="alert">
    <p>{directory.error}</p><Button variant="neutral" onClick={directory.retry}>Retry Projects</Button>
  </div>;
  return <>
    {directory.loading && <p role="status">Loading Projects…</p>}
    {directory.more && <Button type="button" variant="neutral" disabled={directory.loading} onClick={directory.loadMore}>Load more Projects</Button>}
  </>;
}

export function AgentPolicyFields({ value, directory, disabled, onChange }: {
  value: ConnectionPolicy; directory: ProjectDirectory; disabled: boolean; onChange: (value: ConnectionPolicy) => void;
}) {
  const group = useId();
  const selected = value.projects.mode === "selected" ? value.projects.projectIds : null;
  return <>
    <fieldset className="agent-policy-group" disabled={disabled}>
      <legend>Projects</legend>
      <RadioGroup aria-label="Project selection" value={value.projects.mode} disabled={disabled}
        onValueChange={mode => onChange({ ...value, projects: mode === "all" ? { mode: "all" } : { mode: "selected", projectIds: [] } })}>
        <label className="agent-choice" htmlFor={`${group}-all`}>
          <RadioGroupItem id={`${group}-all`} value="all" aria-label="All projects" />
          <span><strong>All projects</strong><small>Includes current and future Projects you can access in this Organization.</small></span>
        </label>
        <label className="agent-choice" htmlFor={`${group}-selected`}>
          <RadioGroupItem id={`${group}-selected`} value="selected" aria-label="Selected projects" />
          <span><strong>Selected projects</strong><small>Only the Projects you choose here.</small></span>
        </label>
      </RadioGroup>
      {selected && <>
        <p role="status">{selected.length} selected</p>
        {!directory.loading && !directory.error && !directory.projects.length && <p>No Projects are available.</p>}
        <ul className="agent-choice-list">
          {directory.projects.map(project => <li key={project.id}><label className="agent-choice">
            <Checkbox aria-label={project.name} checked={selected.includes(project.id)} disabled={disabled || selected.length >= 1000 && !selected.includes(project.id)}
              onCheckedChange={checked => onChange({ ...value, projects: { mode: "selected", projectIds: toggled(selected, project.id, checked) } })} />
            <span><strong>{project.name}</strong><small>{projectRole(project.role)}</small></span>
          </label></li>)}
        </ul>
        <AgentProjectStatus directory={directory} />
      </>}
    </fieldset>
    <details className="agent-policy-group">
      <summary>Permission presets</summary>
      <p>Applying a preset replaces the selected tools and capabilities. Review the selections before saving.</p>
      <div className="agent-actions">{presets.map(preset => <Button key={preset.label} type="button" variant="neutral" disabled={disabled}
        onClick={() => {
          const access = preset.access ?? defaultConnectionPolicy(value.organizationId);
          onChange({ ...value, tools: access.tools, capabilities: access.capabilities });
        }}>{preset.label}</Button>)}</div>
    </details>
    <details className="agent-policy-group">
      <summary>Choose tools ({value.tools.length} of {toolIds.length})</summary>
      <p>Project roles still apply. Publishing and public Link management require an Organization Admin or Project Owner.</p>
      <ul className="agent-choice-list">
        {toolIds.map(id => {
          const tool = toolPolicies[id];
          const needs = tool.require.map(scope => capabilityLabels[scope]).join(", ");
          const sources = "anySource" in tool ? tool.anySource.map(scope => capabilityLabels[scope]).join(", ") : "";
          return <li key={id}><label className="agent-choice">
            <Checkbox aria-label={tool.title} checked={value.tools.includes(id)} disabled={disabled}
              onCheckedChange={checked => onChange({ ...value, tools: toggled(value.tools, id, checked) })} />
            <span><strong>{tool.title}</strong><small>{accessLabels[tool.access]} · {tool.description}</small>
              {needs && <small>Requires {needs}.</small>}
              {sources && <small>Also needs access to the requested source among {sources}.</small>}
              {"managesProject" in tool && <small>Organization Admin or Project Owner.</small>}
            </span>
          </label></li>;
        })}
      </ul>
    </details>
    <details className="agent-policy-group">
      <summary>Content and permissions ({value.capabilities.length} of {capabilities.length})</summary>
      <p>Tools can only use the sources and capabilities selected here.</p>
      <ul className="agent-choice-list agent-capabilities">
        {capabilities.map(scope => <li key={scope}><label className="agent-choice">
          <Checkbox checked={value.capabilities.includes(scope)} disabled={disabled}
            onCheckedChange={checked => onChange({ ...value, capabilities: toggled(value.capabilities, scope, checked) })} />
          <span>{capabilityLabels[scope]}</span>
        </label></li>)}
      </ul>
    </details>
    <p>Use Check operation status to recover changes after a lost reply. Editing requires the current Draft from Fetch content. Publishing requires Validate publication and saved Draft access.</p>
    {value.tools.includes("create_link") && value.capabilities.includes("links:write") && <p>Anyone with a public Shared Link can open its Publication.</p>}
    {value.tools.includes("export_document") && value.capabilities.includes("exports:read") && <p>Packaged exports can contain original image bytes.</p>}
  </>;
}

export function AgentPolicySummary({ policy }: { policy: ConnectionPolicy }) {
  return <>
    <p>{policy.projects.mode === "all" ? "All current and future accessible Projects." : `${policy.projects.projectIds.length} accessible selected Projects.`}</p>
    <h3>Tools</h3><p>{policy.tools.map(tool => toolPolicies[tool].title).join(", ") || "No tools selected."}</p>
    <h3>Capabilities</h3><p>{policy.capabilities.map(scope => capabilityLabels[scope]).join(", ") || "No capabilities selected."}</p>
  </>;
}

export function AgentProjectAccess({ policy, projects }: { policy: ConnectionPolicy; projects: readonly Project[] }) {
  const scoped = projects.filter(project => projectIncluded(policy, project.id));
  return <ul className="agent-summary-list">
    {scoped.map(project => {
      const authority = { organizationId: policy.organizationId, projectId: project.id, canManage: project.role !== "member" };
      const usable = policy.tools.filter(tool => permitsProjectTool(policy, tool, authority));
      const blockedByRole = project.role === "member" ? policy.tools.filter(tool => "managesProject" in toolPolicies[tool]) : [];
      return <li key={project.id}>
        <details>
          <summary>{project.name} · {usable.length} enabled</summary>
          <p>{projectRole(project.role)}</p>
          {!!usable.length && <p>Available through the configured policy: {usable.map(tool => toolPolicies[tool].title).join(", ")}.</p>}
          {!usable.length && <p>No selected tools meet the current role and capability requirements on this Project.</p>}
          {!!blockedByRole.length && <p>Requires Project Owner or Organization Admin: {blockedByRole.map(tool => toolPolicies[tool].title).join(", ")}.</p>}
        </details>
      </li>;
    })}
  </ul>;
}
