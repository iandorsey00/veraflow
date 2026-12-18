import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
await build({
  root,
  configFile: false,
  publicDir: false,
  build: {
    outDir: resolve(root, "apps/windows/.build/engine"),
    emptyOutDir: false,
    target: "es2022",
    minify: false,
    lib: {
      entry: resolve(root, "apps/windows/engine.ts"),
      name: "VeraFlowNative",
      formats: ["iife"],
      fileName: () => "VeraFlowNative.js",
    },
  },
});
