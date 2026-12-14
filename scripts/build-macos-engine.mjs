import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = resolve(process.argv[2] ?? "apps/macos/.build/engine");

await build({
  root,
  configFile: false,
  publicDir: false,
  build: {
    outDir: output,
    emptyOutDir: false,
    copyPublicDir: false,
    target: "safari16",
    minify: false,
    lib: {
      entry: resolve(root, "src/macos-bridge.ts"),
      name: "VeraFlowNative",
      formats: ["iife"],
      fileName: () => "VeraFlowNative.js",
    },
  },
});
