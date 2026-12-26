import { defineConfig } from "vitest/config";

export default defineConfig({
  // De a un archivo: comparten la base de pruebas.
  test: { fileParallelism: false, globalSetup: "scripts/test-setup.ts", include: ["{shared,api,web}/**/*.test.ts"] },
});
