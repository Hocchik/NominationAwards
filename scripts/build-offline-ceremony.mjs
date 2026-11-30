// Empaqueta la ceremonia sin internet (src/offline/ceremony.tsx) en un solo
// archivo: public/offline/ceremonia.js. Corre antes de `next build`; el panel
// lo descarga y lo mete dentro del .html de la ceremonia junto con los votos
// sellados. El CSS no sale de aquí: el panel copia el de la página, que ya trae
// Tailwind, las fuentes y reveal.css.

import { readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = fileURLToPath(new URL("../public/offline", import.meta.url));

await build({
  root,
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir,
    emptyOutDir: true,
    target: "es2022",
    minify: true,
    cssCodeSplit: false,
    lib: {
      entry: fileURLToPath(new URL("../src/offline/ceremony.tsx", import.meta.url)),
      formats: ["iife"],
      name: "CeremoniaSinInternet",
      fileName: () => "ceremonia.js",
    },
    rollupOptions: {
      onwarn(warning, warn) {
        // «"use client"» no significa nada fuera de Next, y libsodium solo
        // prueba import.meta dentro de un try (trae su wasm adentro).
        if (warning.code === "MODULE_LEVEL_DIRECTIVE" || warning.code === "EMPTY_IMPORT_META") return;
        warn(warning);
      },
    },
  },
});

// El CSS que saque Vite no se usa (ver arriba).
for (const name of readdirSync(outDir)) {
  if (name.endsWith(".css")) rmSync(`${outDir}/${name}`, { force: true });
}
console.log("Ceremonia sin internet: public/offline/ceremonia.js");
