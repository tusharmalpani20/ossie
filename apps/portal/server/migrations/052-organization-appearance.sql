-- Existing Organizations preserve their recognized current choices. Initial
-- defaults are explicitly unattributed; future saves retain actor snapshots.
ALTER TABLE organizations
 ADD COLUMN internal_font_pair text,
 ADD COLUMN publication_font_pair text,
 ADD COLUMN appearance_revision bigint NOT NULL DEFAULT 1 CHECK(appearance_revision BETWEEN 1 AND 9007199254740991),
 ADD COLUMN internal_appearance_saved_at timestamptz,
 ADD COLUMN publication_appearance_saved_at timestamptz,
 ADD COLUMN internal_appearance_actor_id ulid REFERENCES users(id),
 ADD COLUMN publication_appearance_actor_id ulid REFERENCES users(id),
 ADD COLUMN internal_appearance_actor_name text,
 ADD COLUMN publication_appearance_actor_name text;
UPDATE organizations SET internal_font_pair=internal_theme,publication_font_pair=publication_theme,
 internal_appearance_saved_at=created_at,publication_appearance_saved_at=created_at;
ALTER TABLE organizations
 ALTER COLUMN internal_font_pair SET NOT NULL,
 ALTER COLUMN internal_font_pair SET DEFAULT 'ossie-pop',
 ALTER COLUMN publication_font_pair SET NOT NULL,
 ALTER COLUMN publication_font_pair SET DEFAULT 'ossie-pop',
 ALTER COLUMN internal_appearance_saved_at SET NOT NULL,
 ALTER COLUMN internal_appearance_saved_at SET DEFAULT clock_timestamp(),
 ALTER COLUMN publication_appearance_saved_at SET NOT NULL,
 ALTER COLUMN publication_appearance_saved_at SET DEFAULT clock_timestamp(),
 ADD CONSTRAINT organizations_appearance_pairs CHECK(
  internal_font_pair IN('ossie-pop','confetti','midnight-signal','citrus-field','atelier','quiet-current') AND
  publication_font_pair IN('ossie-pop','confetti','midnight-signal','citrus-field','atelier','quiet-current')),
 ADD CONSTRAINT organizations_internal_appearance_actor CHECK(
  (internal_appearance_actor_id IS NULL AND internal_appearance_actor_name IS NULL) OR
  (internal_appearance_actor_id IS NOT NULL AND internal_appearance_actor_name IS NOT NULL AND length(internal_appearance_actor_name) BETWEEN 1 AND 120 AND length(btrim(internal_appearance_actor_name))>0)),
 ADD CONSTRAINT organizations_publication_appearance_actor CHECK(
  (publication_appearance_actor_id IS NULL AND publication_appearance_actor_name IS NULL) OR
  (publication_appearance_actor_id IS NOT NULL AND publication_appearance_actor_name IS NOT NULL AND length(publication_appearance_actor_name) BETWEEN 1 AND 120 AND length(btrim(publication_appearance_actor_name))>0));
CREATE TABLE organization_appearance_operations (
 id ulid PRIMARY KEY DEFAULT gen_ulid(),
 actor_id ulid NOT NULL REFERENCES users(id),
 operation_id uuid NOT NULL,
 organization_id ulid NOT NULL REFERENCES organizations(id),
 proposal_text text NOT NULL CHECK(octet_length(proposal_text) BETWEEN 1 AND 4096),
 proposal_digest text NOT NULL CHECK(proposal_digest ~ '^[0-9a-f]{64}$'),
 receipt_text text NOT NULL CHECK(octet_length(receipt_text) BETWEEN 1 AND 16384),
 receipt_digest text NOT NULL CHECK(receipt_digest ~ '^[0-9a-f]{64}$'),
 changed boolean NOT NULL,
 audit_event_id ulid REFERENCES audit_events(id),
 CHECK((changed AND audit_event_id IS NOT NULL) OR (NOT changed AND audit_event_id IS NULL)),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(actor_id,operation_id)
);
CREATE INDEX organization_appearance_operations_scope ON organization_appearance_operations(organization_id,id);
