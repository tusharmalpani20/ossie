import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontLicenseNotices } from "@ossie/ui/build/font-license-notices";
import { dataLicenseNotices } from "@ossie/shared/build/data-license-notices";

export default defineConfig({
  build: { manifest: true },
  plugins: [react(), tailwindcss(), fontLicenseNotices(), dataLicenseNotices()],
  server: {
    proxy: {
      // Extension verification must discover the same origin as the portal.
      "/.well-known/ossie": "http://127.0.0.1:4000",
      "/api": {
        target: "http://127.0.0.1:4000",
        // The live Draft uses an authenticated WebSocket on /api/collaboration.
        ws: true,
      },
    },
  },
});
