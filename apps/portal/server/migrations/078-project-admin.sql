-- Direct project roles are independent of inherited Organization Admin access.
ALTER TABLE project_memberships
  DROP CONSTRAINT project_memberships_role_check,
  ADD CONSTRAINT project_memberships_role_check CHECK (role IN ('owner', 'admin', 'member'));
