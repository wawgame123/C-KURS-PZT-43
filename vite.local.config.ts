import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  root: path("./local-web"),
  publicDir: path("./public"),
  mode: "local-browser",
  resolve: {
    alias: [
      { find: "@", replacement: path("./src") },
      { find: "./live", replacement: path("./src/lib/schedule/live.local.ts") },
    ],
  },
  plugins: [tailwindcss(), react()],
  build: {
    outDir: path("./local-server/wwwroot"),
    emptyOutDir: true,
  },
});
