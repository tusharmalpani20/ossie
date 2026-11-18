import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Project, ProjectPage } from "./projects-api";

export function useAgentProjects(organizationId: string, enabled: boolean) {
  const [state, setState] = useState<{ organizationId: string; projects: Project[]; more: boolean; page: number; error?: string } | null>(null);
  const [request, setRequest] = useState(0);
  const [loading, setLoading] = useState(false);
  const directory = useRef<AbortController | null>(null);
  const current = enabled && state?.organizationId === organizationId ? state : null;
  useEffect(() => {
    if (!organizationId || !enabled) return;
    const controller = new AbortController();
    directory.current = controller;
    setState(null);
    void loadProjects(1, controller.signal);
    return () => {
      directory.current = null;
      controller.abort();
    };
  }, [organizationId, enabled, request]);

  async function loadProjects(page: number, signal: AbortSignal) {
    setLoading(true);
    try {
      const next = await api<ProjectPage>(`/api/organizations/${organizationId}/projects?sort=name&pageSize=100&page=${page}`, undefined, signal);
      if (signal.aborted) return;
      setState(previous => ({
        organizationId, projects: [...new Map([
          ...(previous?.organizationId === organizationId && page > 1 ? previous.projects : []), ...next.items,
        ].map(project => [project.id, project])).values()],
        more: next.page * next.pageSize < next.total, page: next.page,
      }));
    } catch (error) {
      if (!signal.aborted) setState(previous => ({
        organizationId, projects: previous?.organizationId === organizationId ? previous.projects : [],
        more: false, page: 0, error: (error as Error).message,
      }));
    } finally { if (!signal.aborted) setLoading(false); }
  }
  return {
    projects: current?.projects ?? [], error: current?.error, loading: enabled && !!organizationId && (loading || !current),
    more: !!current?.more, loadMore: () => {
      if (!loading && current?.more && directory.current) void loadProjects(current.page + 1, directory.current.signal);
    },
    retry: () => setRequest(value => value + 1),
  };
}
