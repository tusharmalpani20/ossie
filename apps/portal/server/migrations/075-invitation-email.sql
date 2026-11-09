-- Existing copied invitations remain recipient-unbound. Emailed invitations
-- require the signed-in account to match this normalized recipient.
ALTER TABLE invitations ADD COLUMN recipient_email text
  CHECK (recipient_email IS NULL OR (
    length(recipient_email) BETWEEN 3 AND 254
    AND recipient_email=lower(btrim(recipient_email))
    AND recipient_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ));
