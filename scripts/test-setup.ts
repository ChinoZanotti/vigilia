// Base limpia para cada corrida de pruebas. La API se conecta con su rol limitado, igual que en Neon.
import type { TestProject } from "vitest/node";
import "../api/src/testing/context.ts";
import { createTestDatabase, databaseUrl, LOCAL_ADMIN, startPostgres, testApiUrl } from "./postgres.ts";

const NAME = "vigilia_test";

export default async function setup(project: TestProject) {
  // En CI la base la pone GitHub; en la máquina local, scripts/postgres.ts.
  const server = process.env.TEST_DATABASE_ADMIN_URL;
  const stop = server ? null : await startPostgres();
  const admin = server ?? LOCAL_ADMIN;
  await createTestDatabase(admin, NAME);
  project.provide("adminUrl", databaseUrl(admin, NAME));
  project.provide("apiUrl", testApiUrl(admin, NAME));
  return async () => {
    await stop?.();
  };
}
