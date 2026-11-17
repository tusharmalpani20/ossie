CREATE TABLE mcp_personal_tokens (
 authorization_id ulid PRIMARY KEY,
 connection_id ulid NOT NULL,
 owner_id ulid NOT NULL,
 kind text NOT NULL DEFAULT 'pat' CHECK (kind = 'pat'),
 label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 120),
 display_suffix text NOT NULL CHECK (display_suffix ~ '^[A-Za-z0-9_-]{4}$'),
 FOREIGN KEY (authorization_id, connection_id, owner_id, kind)
   REFERENCES mcp_authorizations(id, connection_id, owner_id, kind) ON DELETE CASCADE
);
