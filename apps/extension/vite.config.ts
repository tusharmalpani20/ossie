import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontLicenseNotices } from "@ossie/ui/build/font-license-notices";
import { dataLicenseNotices } from "@ossie/shared/build/data-license-notices";

export default defineConfig({
  plugins: [react(), tailwindcss(), fontLicenseNotices(), dataLicenseNotices()],
  build: {
    outDir: "dist",
    rollupOptions: {
      input: { popup: "popup.html", sidepanel: "sidepanel.html", background: "src/background.ts" },
      output: { entryFileNames: (chunk) => chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js" },
    },
  },
});
