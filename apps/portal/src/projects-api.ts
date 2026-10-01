export type Project = {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string;
  revision: number;
  role: "admin" | "owner" | "member";
  owner: { id: string; name: string };
  memberCount: number;
  updatedAt: string;
};
export type ProjectPage = {
  items: Project[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
