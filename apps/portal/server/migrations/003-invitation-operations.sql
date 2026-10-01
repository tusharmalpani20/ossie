CREATE TABLE invitation_create_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), actor_id ulid NOT NULL REFERENCES users(id),
 operation_id text NOT NULL, invitation_id ulid NOT NULL REFERENCES invitations(id),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(actor_id,operation_id)
);
