import { type ProjectRole } from "@ossie/shared";
export type Project = {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string;
  revision: number;
  role: ProjectRole;
  owner: { id: string; name: string };
  memberCount: number;
  updatedAt: string;
  overview?: { documents: number; demos: number; sharedGuides: number; lastContentUpdatedAt: string | null };
  deletedAt?: string | null;
  recoveryDeadline?: string | null;
};
export type ProjectPage = {
  items: Project[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
