// Aplica las migraciones en Neon. Lo ejecuta una persona, con la conexión directa del rol dueño.
// La conexión se pide sin mostrarla y no se guarda: tampoco queda en el historial de la terminal.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { errorCode } from "../api/src/http/errors.ts";
import { runMigrations } from "./postgres.ts";

let muted = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!muted) process.stdout.write(chunk as Buffer);
    done();
  },
});
const prompt = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });

process.stdout.write("Conexión directa del rol dueño (no se va a ver): ");
muted = true;
const answer = (await prompt.question("")).trim();
muted = false;
console.log();

const secrets = [answer];
try {
  if (!URL.canParse(answer)) throw new Error("Eso no es una dirección de conexión.");
  const url = new URL(answer);
  if (url.hostname.includes("-pooler")) throw new Error("Usá la conexión directa, sin -pooler.");
  secrets.push(url.password, decodeURIComponent(url.password));
  url.searchParams.set("sslmode", "verify-full");
  url.searchParams.delete("channel_binding");
  secrets.push(url.href);
  const target = `${url.hostname}${url.pathname}`;
  const confirmation = await prompt.question(`Se van a aplicar las migraciones en ${target}. Escribí "migrar" para seguir: `);
  if (confirmation.trim() !== "migrar") throw new Error("Cancelado. No se cambió nada.");
  await runMigrations(url.href);
  console.log("Migraciones al día.");
} catch (error) {
  let message = error instanceof Error ? error.message : "Error desconocido";
  // Drizzle deja el motivo real en la causa: acá solo se muestra su código, que no trae datos.
  const code = errorCode(error);
  if (code === "55P03") message = "La base estaba ocupada y no se cambió nada. Volvé a intentarlo en un minuto.";
  else if (code) message += ` (código ${code})`;
  // De la más larga a la más corta, para no dejar restos.
  for (const secret of secrets.filter(Boolean).sort((a, b) => b.length - a.length)) message = message.replaceAll(secret, "…");
  console.error(message);
  process.exitCode = 1;
} finally {
  prompt.close();
}
