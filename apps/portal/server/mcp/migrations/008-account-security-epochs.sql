CREATE TABLE mcp_account_security_epochs (
 owner_id ulid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 epoch bigint NOT NULL CHECK (epoch >= 1)
);
