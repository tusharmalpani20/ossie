import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontLicenseNotices } from "@ossie/ui/build/font-license-notices";

export default defineConfig({
  plugins: [react(), tailwindcss(), fontLicenseNotices()],
});
