// Base limpia para cada corrida de pruebas. La API se conecta con su rol limitado, igual que en Neon.
import { readFile } from "node:fs/promises";
import type { TestProject } from "vitest/node";
import "../api/src/testing/context.ts";
import { databaseUrl, LOCAL_ADMIN, runMigrations, startPostgres, withClient } from "./postgres.ts";

export default async function setup(project: TestProject) {
  // En CI la base la pone GitHub; en la máquina local, scripts/postgres.ts.
  const server = process.env.TEST_DATABASE_ADMIN_URL;
  const stop = server ? null : await startPostgres();
  const admin = server ?? LOCAL_ADMIN;
  const adminUrl = databaseUrl(admin, "vigilia_test");
  await withClient(admin, async (client) => {
    await client.query("DROP DATABASE IF EXISTS vigilia_test WITH (FORCE)");
    await client.query("DROP ROLE IF EXISTS vigilia_api");
    await client.query("CREATE DATABASE vigilia_test");
  });
  await withClient(adminUrl, async (client) => {
    await client.query(await readFile("api/db/rol-api.sql", "utf8"));
    await client.query("ALTER ROLE vigilia_api LOGIN PASSWORD 'solo-pruebas'");
  });
  await runMigrations(adminUrl);

  const apiUrl = new URL(adminUrl);
  apiUrl.username = "vigilia_api";
  apiUrl.password = "solo-pruebas";
  project.provide("adminUrl", adminUrl);
  project.provide("apiUrl", apiUrl.href);
  return async () => {
    await stop?.();
  };
}
