import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  root: rootDir,
  define: {
    "import.meta.env.VITE_SITE_ID": JSON.stringify("calling-card-d3"),
  },
  build: {
    outDir: "_luna_build",
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(rootDir, "luna.html"),
    },
  },
});
