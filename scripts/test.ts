// Vitest falla en Windows si la terminal se abrió en "c:\", en minúscula, como hace VS Code:
// carga sus módulos dos veces. Por eso se normaliza la ruta antes de cargarlo.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

process.chdir(realpathSync.native("."));
process.argv.splice(2, 0, "run");
await import(pathToFileURL(resolve("node_modules/vitest/vitest.mjs")).href);
