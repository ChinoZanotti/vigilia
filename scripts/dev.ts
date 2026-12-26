// Desarrollo: base local con las migraciones al día, front y API. Lo que haya en .env tiene prioridad.
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import concurrently from "concurrently";
import { databaseUrl, LOCAL_ADMIN, runMigrations, startPostgres, withClient } from "./postgres.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

let stop: (() => Promise<void>) | null = null;
if (!process.env.DATABASE_URL) {
  stop = await startPostgres();
  await withClient(LOCAL_ADMIN, async (client) => {
    const { rowCount } = await client.query("SELECT FROM pg_database WHERE datname = 'vigilia_dev'");
    if (!rowCount) await client.query("CREATE DATABASE vigilia_dev");
  });
  process.env.DATABASE_URL = databaseUrl(LOCAL_ADMIN, "vigilia_dev");
  await runMigrations(process.env.DATABASE_URL);
}
process.env.PUBLIC_ORIGIN ??= "http://localhost:5173";
process.env.COOKIE_KEY ||= randomBytes(32).toString("base64");
if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
  console.log("Sin credenciales de Google en .env: todo funciona, salvo iniciar sesión.");
  process.env.GOOGLE_CLIENT_ID = "sin-configurar.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "sin-configurar";
}

const { result } = concurrently(
  [
    { name: "api", command: "npm run dev -w api" },
    { name: "web", command: "npm run dev -w web" },
  ],
  { killOthersOn: ["failure", "success"] },
);
// Ctrl+C llega también a los hijos: acá solo hay que esperar para apagar la base.
process.on("SIGINT", () => undefined);
await result.catch(() => undefined);
await stop?.();
