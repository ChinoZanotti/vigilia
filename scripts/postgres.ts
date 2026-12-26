// Postgres propio del proyecto, en .local/: no toca otras bases de esta máquina.
// Usa los programas ya instalados y solo escucha en 127.0.0.1. Es para datos ficticios.
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const run = promisify(execFile);
const migrationsFolder = resolve("api/db/migrations");

export interface Cluster {
  port: number;
  data: string;
}
export const LOCAL: Cluster = { port: 54329, data: resolve(".local/postgres") };
/** Aparte, para que las pruebas de navegador puedan correr a la vez que las demás. */
export const LOCAL_E2E: Cluster = { port: 54330, data: resolve(".local/postgres-e2e") };
export const adminUrl = ({ port }: Cluster) => `postgres://postgres@127.0.0.1:${port}/postgres`;
export const LOCAL_ADMIN = adminUrl(LOCAL);

function program(name: string): string {
  const file = process.platform === "win32" ? `${name}.exe` : name;
  const folder = [process.env.PG_BIN ?? "", ...(process.env.PATH ?? "").split(delimiter)].find(
    (dir) => dir && existsSync(join(dir, file)) && existsSync(join(dir, process.platform === "win32" ? "initdb.exe" : "initdb")),
  );
  if (!folder) throw new Error("Falta PostgreSQL 18. Instalalo o indicá su carpeta bin en la variable PG_BIN.");
  return join(folder, file);
}

const isRunning = (data: string) =>
  run(program("pg_ctl"), ["status", "-D", data]).then(
    () => true,
    () => false,
  );

/** Arranca la base si hace falta. Devuelve cómo detenerla, o null si ya estaba en marcha. */
export async function startPostgres({ port, data }: Cluster = LOCAL): Promise<(() => Promise<void>) | null> {
  if (await isRunning(data)) return null;
  if (!existsSync(join(data, "PG_VERSION"))) {
    await mkdir(data, { recursive: true });
    await run(program("initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"]);
  }
  await new Promise<void>((done, fail) => {
    // Sin heredar la salida: en Windows, si no, el comando no termina nunca.
    const args = ["start", "-w", "-t", "30", "-D", data, "-l", join(data, "server.log"), "-o", `-p ${port} -h 127.0.0.1`];
    spawn(program("pg_ctl"), args, { stdio: "ignore" })
      .on("error", fail)
      .on("exit", (code) => (code === 0 ? done() : fail(new Error(`Postgres no arrancó: mirá ${join(data, "server.log")}`))));
  });
  return async () => {
    await run(program("pg_ctl"), ["stop", "-w", "-m", "fast", "-D", data]);
  };
}

export async function withClient<T>(url: string, action: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    return await action(client);
  } finally {
    await client.end();
  }
}

export const runMigrations = (url: string) =>
  withClient(url, (client) => migrate(drizzle(client), { migrationsFolder }));

/** Dirección de la API en las pruebas: con su rol limitado, igual que en Neon. */
export function testApiUrl(admin: string, name: string): string {
  const url = new URL(databaseUrl(admin, name));
  url.username = "vigilia_api";
  url.password = "solo-pruebas";
  return url.href;
}

/** Base de pruebas vacía, con el rol de la API y las migraciones. Borra la anterior. */
export async function createTestDatabase(admin: string, name: string): Promise<void> {
  // El rol lleva una clave publicada en este repositorio: nunca en un servidor accesible desde afuera.
  const target = new URL(admin);
  if (!["localhost", "127.0.0.1"].includes(target.hostname) || target.searchParams.has("host")) {
    throw new Error("Las pruebas solo usan una base de esta máquina.");
  }
  const url = databaseUrl(admin, name);
  await withClient(admin, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await client.query("DROP ROLE IF EXISTS vigilia_api");
    await client.query(`CREATE DATABASE ${name}`);
  });
  await withClient(url, async (client) => {
    await client.query(await readFile("api/db/rol-api.sql", "utf8"));
    await client.query("ALTER ROLE vigilia_api LOGIN PASSWORD 'solo-pruebas'");
  });
  await runMigrations(url);
}

export function databaseUrl(admin: string, name: string): string {
  const url = new URL(admin);
  url.pathname = `/${name}`;
  return url.href;
}
