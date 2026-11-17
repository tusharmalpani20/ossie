import { defineConfig, loadEnv } from "vite";
import { fileURLToPath } from "node:url";
import { resolvePortalDestination } from "./build/portal-destination";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontLicenseNotices } from "@ossie/ui/build/font-license-notices";

const environmentRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode, command }) => {
  // Read root environment files centrally, then select only public destination
  // settings. Never spread the loaded environment into client definitions.
  const loaded = loadEnv(mode, environmentRoot, "");
  const portalUrl = resolvePortalDestination({
    PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL ?? loaded.PUBLIC_BASE_URL,
    VITE_APP_URL: process.env.VITE_APP_URL ?? loaded.VITE_APP_URL,
  }, command);
  return {
    envDir: environmentRoot,
    define: { "import.meta.env.VITE_APP_URL": JSON.stringify(portalUrl) },
    plugins: [react(), tailwindcss(), fontLicenseNotices(), {
      name: "ossie-landing-portal-destination",
      transformIndexHtml: { order: "pre", handler: html => html.replaceAll("%OSSIE_PORTAL_URL%", portalUrl) },
    }],
  };
});
