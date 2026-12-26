import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["{shared,api,web}/**/*.test.ts"] },
});
