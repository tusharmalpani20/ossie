// The enclosing query aliases mcp_authorizations as a. An OAuth grant can
// still be used while either its access token or refresh token is current.
export const authorizationState = `CASE WHEN a.revoked_at IS NOT NULL THEN 'revoked'
  WHEN a.expires_at<=clock_timestamp() OR (a.kind='oauth' AND NOT (
    EXISTS(SELECT 1 FROM mcp_access_credentials ac
      LEFT JOIN mcp_oauth_access_tokens provider_access ON provider_access.id=ac.oauth_provider_token_id
      WHERE ac.authorization_id=a.id AND ac.revoked_at IS NULL AND ac.expires_at>clock_timestamp()
      AND (ac.oauth_provider_token_id IS NULL OR (provider_access.revoked IS NULL AND provider_access."expiresAt">clock_timestamp())))
    OR EXISTS(SELECT 1 FROM mcp_oauth_refresh_tokens r WHERE r."authorizationCodeId"=a.oauth_family_id
      AND r."clientId"=a.oauth_client_id AND r.revoked IS NULL AND r."expiresAt">clock_timestamp())
  )) THEN 'expired' ELSE 'authorized' END`;
