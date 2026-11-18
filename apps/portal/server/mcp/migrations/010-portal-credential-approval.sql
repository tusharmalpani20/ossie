ALTER TABLE mcp_authorizations
 ADD COLUMN portal_approved_policy jsonb CHECK (jsonb_typeof(portal_approved_policy) = 'object'),
 ADD COLUMN portal_approved_policy_version integer CHECK (portal_approved_policy_version > 0),
 ADD CHECK ((portal_approved_policy IS NULL) = (portal_approved_policy_version IS NULL));
