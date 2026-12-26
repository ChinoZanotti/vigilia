// Prueba técnica de la fase 3. Uso: npm run probe -- <url del front> <url de la API>
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { csp } from "../web/csp.ts";

const [front, api] = process.argv.slice(2).map((url) => new URL(url).origin);
if (!front || !api) throw new Error("Uso: npm run probe -- <url del front> <url de la API>");

const local = new URL(front).hostname === "localhost";
const config = readFileSync(new URL("../render.yaml", import.meta.url), "utf8");
if (!local && !config.includes(`destination: ${api}/api/*\n`)) {
  throw new Error("render.yaml no apunta a esa API: copiá su dirección del panel de Render y corregí la reescritura.");
}

let failures = 0;
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failures++;
  console.log(`${ok ? "ok   " : "FALLA"} ${name}${ok ? "" : ` → ${JSON.stringify(detail)}`}`);
}
const call = (url: string, init: RequestInit = {}) =>
  fetch(url, { redirect: "manual", signal: AbortSignal.timeout(90_000), ...init });

const start = performance.now();
const health = await call(`${front}/api/health`);
console.log(`Primera respuesta: ${((performance.now() - start) / 1000).toFixed(1)} s (si la API dormía, es el arranque en frío)`);
check("la API responde por el dominio del front", health.status === 200, health.status);
check("no-store llega intacto", health.headers.get("cache-control") === "no-store", health.headers.get("cache-control"));

await Promise.all(
  ["POST", "PUT", "PATCH", "DELETE"].map(async (method) => {
    const res = await call(`${front}/api/probe/echo`, {
      method,
      headers: { "Content-Type": "application/json", Origin: front },
      body: JSON.stringify({ nota: "ñandú" }),
    });
    const text = await res.text();
    const expected = { method, body: { nota: "ñandú" }, origin: front, contentType: "application/json", cookie: false };
    check(`${method} conserva método, cuerpo y Origin`, text === JSON.stringify(expected), [res.status, text.slice(0, 200)]);
  }),
);

const redirect = await call(`${front}/api/probe/redirect`);
check("la redirección 302 no se sigue ni se cambia", redirect.status === 302, redirect.status);
check("Location queda en el front", new URL(redirect.headers.get("location") ?? "", front).href === `${front}/?probe=ok`, redirect.headers.get("location"));
check("Set-Cookie llega completa", /^__Host-probe=1;.*HttpOnly; Secure; SameSite=Lax$/.test(redirect.headers.getSetCookie()[0] ?? ""), redirect.headers.getSetCookie());

const missing = await call(`${front}/api/nada`);
check("un 404 de la API no cae en el front", missing.status === 404 && (await missing.text()).includes("not_found"), missing.status);
const deep = await call(`${front}/ruta/interna`);
check("una ruta interna abre el front", deep.status === 200 && (await deep.text()).includes('id="root"'), deep.status);
const home = await call(front);
const expectedHeaders = {
  "content-security-policy": csp,
  // La vista previa local solo trae la CSP; el resto lo pone Render.
  ...(!local && {
    // Render reemplaza la nuestra por una más larga.
    "strict-transport-security": "max-age=315360000; includeSubdomains; preload",
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
    "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  }),
};
for (const [path, res] of [["/", home], ["/ruta/interna", deep]] as const) {
  for (const [name, value] of Object.entries(expectedHeaders)) {
    check(`${path} trae ${name}`, res.headers.get(name) === value, res.headers.get(name));
  }
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.goto(`${front}/api/probe/redirect`);
  check("el navegador vuelve al front", page.url() === `${front}/?probe=ok`, page.url());
  const cookie = await page.evaluate(async () => ((await (await fetch("/api/probe/echo")).json()) as { cookie: boolean }).cookie);
  check("el navegador guarda la cookie y la devuelve", cookie);
  const origin = await page.evaluate(
    async () => ((await (await fetch("/api/probe/echo", { method: "POST" })).json()) as { origin: string | null }).origin,
  );
  check("el navegador manda su Origin", origin === front, origin);
} finally {
  await browser.close();
}

// Muestra tu IP pública: no pegues esta parte en un lugar público.
// El elemento N es la IP que daría "trust proxy" = N. Descartar todo N que muestre 203.0.113.7.
console.log("\nSaltos que ve la API (5 muestras):");
for (const [name, origin] of [["front", front], ["directa", api]] as const) {
  for (const fake of [null, "203.0.113.7"]) {
    const samples = new Set<string>();
    for (let n = 0; n < 5; n++) {
      const res = await call(`${origin}/api/probe/ip`, fake ? { headers: { "X-Forwarded-For": fake } } : {});
      samples.add(await res.text());
    }
    for (const sample of samples) console.log(`  ${name}${fake ? " con cabecera falsificada" : ""}: ${sample}`);
  }
}
console.log(failures ? `\n${failures} fallas` : "\nTodo bien");
process.exitCode = failures ? 1 : 0;
