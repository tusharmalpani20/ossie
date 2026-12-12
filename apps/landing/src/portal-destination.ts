// The build selects a single public origin for all portal links.
const configuredPortalUrl = import.meta.env.VITE_APP_URL;
if (!configuredPortalUrl) throw new Error("The landing portal destination was not configured at startup.");
export const portalUrl = configuredPortalUrl;
export const portalSignInUrl = new URL('/signin', portalUrl).href;
