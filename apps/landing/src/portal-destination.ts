// Vite resolves this one public value from the deployment environment for both
// navigation and illustrative host labels. No server secrets enter this module.
const configuredPortalUrl = import.meta.env.VITE_APP_URL;
if (!configuredPortalUrl) throw new Error("The landing portal destination was not configured at startup.");
export const portalUrl = configuredPortalUrl;
export const portalSignInUrl = new URL('/signin', portalUrl).href;
export const portalHost = new URL(portalUrl).host;
