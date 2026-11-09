CREATE TABLE password_reset_tokens (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), user_id ulid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 credential_digest text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '1 hour', consumed_at timestamptz, revoked_at timestamptz
);
CREATE INDEX password_reset_user_idx ON password_reset_tokens(user_id);
CREATE TABLE email_messages (
 id ulid PRIMARY KEY DEFAULT gen_ulid(), purpose text NOT NULL CHECK(purpose IN ('invitation','password_reset')),
 invitation_id ulid REFERENCES invitations(id) ON DELETE CASCADE,
 reset_token_id ulid REFERENCES password_reset_tokens(id) ON DELETE CASCADE,
 recipient text NOT NULL, encrypted_payload text,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processing','accepted','failed','cancelled')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 created_at timestamptz NOT NULL DEFAULT now(), next_attempt_at timestamptz NOT NULL DEFAULT now(),
 first_attempt_at timestamptz, lease_id text, lease_until timestamptz, provider_id text,
 CHECK((purpose='invitation' AND invitation_id IS NOT NULL AND reset_token_id IS NULL)
   OR (purpose='password_reset' AND reset_token_id IS NOT NULL AND invitation_id IS NULL))
);
CREATE INDEX email_messages_pending_idx ON email_messages(state,next_attempt_at);
CREATE TABLE recovery_rate_limits (
 bucket text PRIMARY KEY, window_start timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 1
);
