import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontLicenseNotices } from "@ossie/ui/build/font-license-notices";
import { dataLicenseNotices } from "@ossie/shared/build/data-license-notices";

export default defineConfig({
  plugins: [react(), tailwindcss(), fontLicenseNotices(), dataLicenseNotices()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:4000",
    },
  },
});
