CREATE TABLE IF NOT EXISTS users (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), name text NOT NULL, email text NOT NULL UNIQUE,
 password_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS organizations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), name text NOT NULL, slug text NOT NULL UNIQUE,
 internal_theme text NOT NULL DEFAULT 'ossie-pop', publication_theme text NOT NULL DEFAULT 'ossie-pop',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS organization_memberships (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), organization_id ulid NOT NULL REFERENCES organizations(id),
 user_id ulid NOT NULL REFERENCES users(id), role text NOT NULL CHECK (role IN ('admin','member')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (organization_id,user_id)
);
CREATE TABLE IF NOT EXISTS sessions (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), user_id ulid NOT NULL REFERENCES users(id),
 credential_digest text NOT NULL UNIQUE, active_organization_id ulid REFERENCES organizations(id),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
CREATE TABLE IF NOT EXISTS invitations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), organization_id ulid NOT NULL REFERENCES organizations(id),
 creator_id ulid NOT NULL REFERENCES users(id), role text NOT NULL CHECK (role IN ('admin','member')),
 credential_digest text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days', revoked_at timestamptz,
 accepted_at timestamptz, accepted_by ulid REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS audit_events (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), organization_id ulid REFERENCES organizations(id),
 actor_id ulid NOT NULL REFERENCES users(id), target_id ulid NOT NULL,
 operation text NOT NULL, summary jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS memberships_user_idx ON organization_memberships(user_id);
CREATE INDEX IF NOT EXISTS invitations_organization_idx ON invitations(organization_id);
CREATE INDEX IF NOT EXISTS audit_organization_idx ON audit_events(organization_id,created_at);
