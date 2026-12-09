import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import fs from "fs";

const versionFile = [
  path.resolve(__dirname, "../VERSION"),
  path.resolve(__dirname, "VERSION"),
].find((f) => fs.existsSync(f));
const version = versionFile
  ? fs.readFileSync(versionFile, "utf-8").trim()
  : "0.0.0-dev";

/**
 * pdf.js' own data files, served from this origin under `/pdfjs/<version>/`.
 *
 * The PDF preview (`src/components/filePreview/pdfjs.ts`) needs the character
 * maps, the standard fonts and the plain-JavaScript image decoders at run
 * time, and the app's Content-Security-Policy allows no other origin. The
 * version is in the path because the static server caches `.js` and `.ttf`
 * for a year: a pdf.js upgrade must not be answered from an old cache.
 * Licence files travel with what they cover.
 */
function pdfjsAssets(): Plugin {
  const root = path.resolve(__dirname, "node_modules/pdfjs-dist");
  const { version } = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf-8"),
  ) as { version: string };
  const prefix = `/pdfjs/${version}/`;
  // The WebAssembly decoders are left out on purpose: the policy refuses them.
  const wasmFiles = fs
    .readdirSync(path.join(root, "wasm"))
    .filter((f) => f.endsWith("_nowasm_fallback.js") || /^LICENSE_(PDFJS_)?(JBIG2|OPENJPEG)$/.test(f))
    .map((f) => `wasm/${f}`);
  const files = new Set([
    ...["cmaps", "standard_fonts"].flatMap((dir) =>
      fs.readdirSync(path.join(root, dir)).map((f) => `${dir}/${f}`),
    ),
    ...wasmFiles,
  ]);
  return {
    name: "turbo-ea:pdfjs-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        const rel = url.startsWith(prefix) ? url.slice(prefix.length) : "";
        if (!files.has(rel)) return next();
        res.setHeader(
          "Content-Type",
          rel.endsWith(".js") ? "text/javascript" : "application/octet-stream",
        );
        fs.createReadStream(path.join(root, rel)).pipe(res);
      });
    },
    generateBundle() {
      for (const rel of files) {
        this.emitFile({
          type: "asset",
          fileName: `${prefix.slice(1)}${rel}`,
          source: fs.readFileSync(path.join(root, rel)),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsAssets()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    sourcemap: true,
  },
  // pdf.js starts its worker as a module and imports its decoders from it.
  worker: {
    format: "es",
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
});
