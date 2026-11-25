import { cp, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const appOutput = resolve(rootDir, "_deploy_d3_app");
const hostingOutput = resolve(rootDir, "_deploy_d3_combined");

await build({
  configFile: resolve(rootDir, "vite.config.js"),
  mode: "d3",
  build: { outDir: appOutput },
});

await rm(hostingOutput, { recursive: true, force: true });
await mkdir(hostingOutput, { recursive: true });

async function copyStaticFiles(sourceDir, destinationDir) {
  for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
    if (entry.name === "assets" || (entry.isFile() && extname(entry.name).toLowerCase() === ".html")) {
      continue;
    }

    await cp(join(sourceDir, entry.name), join(destinationDir, entry.name), { recursive: true });
  }
}

await cp(join(appOutput, "index.html"), join(hostingOutput, "index.html"));
await cp(join(appOutput, "index.html"), join(hostingOutput, "client-admin.html"));
await cp(join(appOutput, "assets"), join(hostingOutput, "assets"), { recursive: true });
await copyStaticFiles(appOutput, hostingOutput);

const adminHtml = await readFile(join(hostingOutput, "client-admin.html"), "utf8");
if (!adminHtml.includes("/assets/")) {
  throw new Error("The D3 app build does not reference its bundled assets.");
}

console.log("Built D3 hosting output with the data-driven Luna homepage and client-admin route.");
