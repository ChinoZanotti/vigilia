import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { globalSetup: "scripts/test-setup.ts", include: ["{shared,api,web}/**/*.test.ts"] },
});
