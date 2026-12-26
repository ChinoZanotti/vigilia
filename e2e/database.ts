import { adminUrl, createTestDatabase, LOCAL_E2E, startPostgres, testApiUrl } from "../scripts/postgres.ts";

const NAME = "vigilia_e2e";
const server = process.env.TEST_DATABASE_ADMIN_URL;
const admin = server ?? adminUrl(LOCAL_E2E);

export const DATABASE_URL = testApiUrl(admin, NAME);

/** Playwright la corre una vez, antes de las pruebas. La API ya está en marcha, pero se conecta recién con el primer pedido. */
export default async function setup() {
  const stop = server ? null : await startPostgres(LOCAL_E2E);
  await createTestDatabase(admin, NAME);
  return async () => {
    await stop?.();
  };
}
