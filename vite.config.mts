import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync } from "fs";
import { notices } from "./scripts/notices.mjs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
// NetConfig's licence and the licence texts of the open-source parts, beside the page (scripts/notices.mjs).
const licences = () => ({ name: "netconfig-licences", generateBundle(this: any) {
  this.emitFile({ type: "asset", fileName: "THIRD-PARTY-NOTICES.txt", source: notices([...this.getModuleIds()]) });
  this.emitFile({ type: "asset", fileName: "LICENSE.txt", source: readFileSync(new URL("./LICENSE", import.meta.url), "utf8") }); } });
// One self-contained dist/index.html (plus public/ files such as netconfig/oui.json), loaded by the desktop app.
export default defineConfig({
  base: "./",
  plugins: [react(), viteSingleFile(), licences()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 20000 },
});
