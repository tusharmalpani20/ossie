CREATE TABLE deployment_identity (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 id ulid NOT NULL UNIQUE DEFAULT gen_ulid()
);
INSERT INTO deployment_identity(singleton) VALUES (true);

CREATE TABLE extension_authorizations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id),
 operation_id text NOT NULL, instance_id ulid NOT NULL REFERENCES deployment_identity(id), origin text NOT NULL,
 code_digest text NOT NULL UNIQUE CHECK (code_digest ~ '^[0-9a-f]{64}$'),
 code_challenge text NOT NULL CHECK (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
 credential_digest text NOT NULL CHECK (credential_digest ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '5 minutes',
 consumed_at timestamptz, revoked_at timestamptz,
 UNIQUE(actor_id,operation_id), CHECK (consumed_at IS NULL OR revoked_at IS NULL)
);
ALTER TABLE sessions ADD COLUMN kind text NOT NULL DEFAULT 'portal' CHECK (kind IN ('portal','extension'));
ALTER TABLE sessions ADD COLUMN extension_authorization_id ulid UNIQUE REFERENCES extension_authorizations(id);
ALTER TABLE sessions ADD CONSTRAINT sessions_authorization_kind CHECK (
 (kind='portal' AND extension_authorization_id IS NULL) OR (kind='extension' AND extension_authorization_id IS NOT NULL)
);
CREATE INDEX extension_authorizations_actor_idx ON extension_authorizations(actor_id,created_at);
