import { useId } from "react";
import { ChevronDown, Image, Info, Link2, RotateCw } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Checkbox } from "@ossie/ui/components/checkbox";
import { IconButton } from "@ossie/ui/components/icon-button";
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import type { Project } from "./projects-api";
import { capabilities, capabilityLabels, defaultConnectionPolicy, toolIds, toolPolicies, permitsProjectTool, type ConnectionPolicy, type ToolId } from "@ossie/mcp/policy";

export type ProjectDirectory = ReturnType<typeof import("./use-agent-projects").useAgentProjects>;
const toolHelp: Record<ToolId, string> = {
  list_project_media: "Find approved images in the Project Media Library.",
  edit_draft_structure: "Change Draft details or organize its sections, steps, chapters and screens.",
  edit_draft_screenshot: "Attach, replace or crop a screenshot and manage Document marks.",
  redact_screenshot: "Remove pixels from a new copy of a Document screenshot.",
  get_connection_info: "See what this connection can access.",
  list_projects: "See which Projects are available.",
  create_project: "Create a Project in this Organization. Available with All projects.",
  search: "Find text in saved Drafts and Publications.",
  fetch: "Open a specific Draft, Publication, or History snapshot.",
  list_publications: "See the published versions of a Document or Demo.",
  list_links: "See Shared Links and whether they still work.",
  get_analytics: "View reports for Projects, content, or Links.",
  upload_screenshot: "Save a screenshot in the Project Media Library for use in a new Draft.",
  create_draft: "Start a Document or Demo Draft.",
  update_document_block: "Edit text or accessibility details in a Document Draft.",
  update_demo_screen: "Edit Screen text or accessibility details, or add highlights and text callouts.",
  validate_publication: "See what needs fixing before a Draft can be published.",
  publish_content: "Publish a saved version of a Document or Demo.",
  create_link: "Give anyone with the link access to a published version.",
  revoke_link: "Turn off an existing public Link.",
  get_operation_status: "Check whether a previous action finished.",
  export_document: "Download a Draft or Publication as PDF, HTML, or Markdown.",
  get_history: "View earlier saved versions.",
  get_content_image: "Get an image preview from a saved version.",
};
const toggled = <T,>(list: readonly T[], item: T, enabled: boolean) =>
  enabled ? [...list.filter(value => value !== item), item] : list.filter(value => value !== item);

const guideTools = ["get_connection_info", "list_projects", "search", "fetch", "list_publications"] as const;
const presets: { label: string; access?: Pick<ConnectionPolicy, "tools" | "capabilities"> }[] = [
  { label: "Default access" },
  { label: "Read guides", access: { tools: guideTools, capabilities: ["connection:read", "content:read"] } },
  { label: "Draft authoring", access: {
    tools: [...guideTools, "upload_screenshot", "create_draft", "update_document_block", "update_demo_screen", "get_operation_status"],
    capabilities: ["connection:read", "content:read", "draft:read", "draft:write", "screenshots:upload"],
  } },
];

export const projectRole = (role: Project["role"]) => ({
  admin: "Organization Admin", owner: "Project Owner", member: "Project Member",
})[role];
export const projectIncluded = (policy: ConnectionPolicy, id: string) =>
  policy.projects.mode === "all" || policy.projects.projectIds.includes(id);
export const selectedProjectLabel = (count: number) => `${count} selected ${count === 1 ? "Project" : "Projects"}`;

export function AgentProjectStatus({ directory }: { directory: ProjectDirectory }) {
  if (directory.error) return <div className="ossie-alert" role="alert">
    <p>{directory.error}</p><IconButton label="Retry Projects" type="button" variant="neutral" onClick={directory.retry}><RotateCw aria-hidden="true" /></IconButton>
  </div>;
  return <>
    {directory.loading && <p role="status">Loading Projects…</p>}
    {directory.more && <IconButton label="Load more Projects" type="button" variant="neutral" disabled={directory.loading}
      onClick={directory.loadMore}><ChevronDown aria-hidden="true" /></IconButton>}
  </>;
}

export function AgentPolicyFields({ value, directory, disabled, onChange, saveNoteId }: {
  value: ConnectionPolicy; directory: ProjectDirectory; disabled: boolean; onChange: (value: ConnectionPolicy) => void;
  saveNoteId?: string;
}) {
  const group = useId();
  const selected = value.projects.mode === "selected" ? value.projects.projectIds : null;
  const fullAccess = defaultConnectionPolicy(value.organizationId);
  const publicLinks = value.tools.includes("create_link") && value.capabilities.includes("links:write");
  const originalImages = value.tools.includes("export_document") && value.capabilities.includes("exports:read");
  return <>
    <fieldset className="agent-project-scope" disabled={disabled}>
      <legend className="agent-policy-label">Projects</legend>
      <RadioGroup className="agent-scope-grid" aria-label="Project selection" value={value.projects.mode} disabled={disabled}
        onValueChange={mode => onChange({ ...value, projects: mode === "all" ? { mode: "all" } : { mode: "selected", projectIds: [] } })}>
        <label className="agent-choice agent-scope-choice" data-selected={selected === null} htmlFor={`${group}-all`}>
          <RadioGroupItem id={`${group}-all`} value="all" aria-label="All projects" aria-describedby={`${group}-all-description`} />
          <span><strong>All projects</strong><small id={`${group}-all-description`}>Current and future projects you can access</small></span>
        </label>
        <label className="agent-choice agent-scope-choice" data-selected={selected !== null} htmlFor={`${group}-selected`}>
          <RadioGroupItem id={`${group}-selected`} value="selected" aria-label="Selected projects" aria-describedby={`${group}-selected-description`} />
          <span><strong>Selected projects</strong><small id={`${group}-selected-description`}>Only the projects you handpick for your agent.</small></span>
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
    <section className="agent-access-presets" aria-label="Permission presets">
      <h3 className="agent-policy-label">Permissions</h3>
      <div className="agent-actions">{presets.map(preset => {
        const access = preset.access ?? fullAccess;
        const active = value.tools.length === access.tools.length && access.tools.every(tool => value.tools.includes(tool))
          && value.capabilities.length === access.capabilities.length && access.capabilities.every(scope => value.capabilities.includes(scope));
        return <Button key={preset.label} type="button" size="sm" variant={active ? "default" : "neutral"} aria-pressed={active}
          disabled={disabled} onClick={() => onChange({ ...value, tools: access.tools, capabilities: access.capabilities })}>{preset.label}</Button>;
      })}</div>
    </section>
    <details className="agent-policy-group">
      <summary>Choose tools ({value.tools.length} of {toolIds.length})</summary>
      <ul className="agent-choice-list">
        {toolIds.map(id => {
          const tool = toolPolicies[id];
          const enabled = value.tools.includes(id);
          const missing = tool.require.filter(scope => !value.capabilities.includes(scope)).map(scope => capabilityLabels[scope]);
          const sources = "anySource" in tool && !tool.anySource.some(scope => value.capabilities.includes(scope))
            ? tool.anySource.map(scope => capabilityLabels[scope]).join(", ") : "";
          const hasMissingAccess = enabled && (missing.length > 0 || !!sources);
          const helpId = `${group}-${id}-help`;
          return <li key={id}><label className="agent-choice">
            <Checkbox aria-label={tool.title} aria-describedby={helpId} checked={enabled} disabled={disabled}
              onCheckedChange={checked => onChange({ ...value, tools: toggled(value.tools, id, checked) })} />
            <span><strong>{tool.title}</strong>
              <small id={helpId}>{toolHelp[id]}
                {hasMissingAccess && <> {missing.length > 0 && <>Needs {missing.join(", ")}.</>} {sources && <>Needs one of {sources}.</>}</>}
                {"managesProject" in tool && <> For Organization Admins and Project Owners.</>}
              </small>
            </span>
          </label></li>;
        })}
      </ul>
      <small className="agent-tool-note">Project roles still apply.</small>
    </details>
    <details className="agent-policy-group">
      <summary>Data access ({value.capabilities.length} of {capabilities.length})</summary>
      <ul className="agent-choice-list agent-capabilities">
        {capabilities.map(scope => <li key={scope}><label className="agent-choice">
          <Checkbox checked={value.capabilities.includes(scope)} disabled={disabled}
            onCheckedChange={checked => onChange({ ...value, capabilities: toggled(value.capabilities, scope, checked) })} />
          <span>{capabilityLabels[scope]}</span>
        </label></li>)}
      </ul>
    </details>
    {(publicLinks || originalImages || saveNoteId) && <ul className="agent-access-notes">
      {publicLinks && <li><Link2 aria-hidden="true" /><span>Anyone with a public Link can view its Publication.</span></li>}
      {originalImages && <li><Image aria-hidden="true" /><span>Exports can include original images.</span></li>}
      {saveNoteId && <li><Info aria-hidden="true" /><span id={saveNoteId}>Saving updates all active MCP logins and tokens.</span></li>}
    </ul>}
  </>;
}

export function AgentPolicySummary({ policy, showProjects = true }: { policy: ConnectionPolicy; showProjects?: boolean }) {
  return <>
    {showProjects && <p>{policy.projects.mode === "all" ? "All current and future accessible Projects" : selectedProjectLabel(policy.projects.projectIds.length)}</p>}
    <h3>Tools</h3>
    {policy.tools.length ? <ul className="agent-access-tags" aria-label="Tools">
      {policy.tools.map(tool => <li key={tool}>{toolPolicies[tool].title}</li>)}
    </ul> : <p>No tools selected.</p>}
    <h3>Data access</h3>
    {policy.capabilities.length ? <ul className="agent-access-tags agent-data-tags" aria-label="Data access">
      {policy.capabilities.map(scope => <li key={scope}>{capabilityLabels[scope]}</li>)}
    </ul> : <p>No data access selected.</p>}
  </>;
}

export function AgentProjectAccess({ policy, projects }: { policy: ConnectionPolicy; projects: readonly Project[] }) {
  const scoped = projects.filter(project => projectIncluded(policy, project.id));
  const projectTools = policy.tools.filter(tool => !("organizationScope" in toolPolicies[tool]));
  return <ul className="agent-summary-list">
    {scoped.map(project => {
      const authority = { organizationId: policy.organizationId, projectId: project.id, canManage: project.role !== "member" };
      const usable = projectTools.filter(tool => permitsProjectTool(policy, tool, authority));
      const blockedByRole = project.role === "member" ? projectTools.filter(tool => "managesProject" in toolPolicies[tool]) : [];
      return <li key={project.id}>
        <details>
          <summary><span className="agent-project-summary"><strong>{project.name}</strong>
            <span className="project-role-badge">{usable.length} available</span></span></summary>
          <div className="agent-project-details">
            <p>{projectRole(project.role)}</p>
            {!usable.length ? <p>No selected tools are available here.</p>
              : usable.length === projectTools.length ? <p>All selected tools are available.</p>
              : <ul className="agent-access-tags" aria-label="Available tools">
                {usable.map(tool => <li key={tool}>{toolPolicies[tool].title}</li>)}
              </ul>}
            {!!blockedByRole.length && <p>Admin or Owner only: {blockedByRole.map(tool => toolPolicies[tool].title).join(", ")}.</p>}
          </div>
        </details>
      </li>;
    })}
  </ul>;
}
