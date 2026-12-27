import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

/** Pedidos a otros sitios y bloqueos de la CSP: no tiene que haber ninguno. */
async function watch(page: Page) {
  const problems: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== "http://localhost:4173") problems.push(request.url());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.exposeFunction("avisarBloqueo", (directive: string) => problems.push(directive));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      void (window as unknown as { avisarBloqueo: (d: string) => Promise<void> }).avisarBloqueo(event.violatedDirective);
    });
  });
  return problems;
}

for (const { path, fonts } of [
  { path: "/", fonts: ["Jost", "IBM Plex Mono"] },
  { path: "/sistemas", fonts: ["Jost"] },
  { path: "/acceso", fonts: ["Jost", "Google Sans"] },
  { path: "/privacidad", fonts: ["Jost"] },
  { path: "/no-existe", fonts: ["Jost"] },
]) {
  test(`${path} entra en 390 px, con fuentes propias y sin salir del sitio`, async ({ page }, info) => {
    const problems = await watch(page);
    if (path !== "/acceso") await page.addInitScript(() => localStorage.setItem("vigilia:sesion", "yes"));
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const loaded = () => page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replaceAll('"', "")));
    await expect.poll(loaded).toEqual(expect.arrayContaining(fonts));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: info.outputPath("pantalla.png") });
    expect(problems).toEqual([]);
  });
}

test("una dirección inexistente ofrece ir a Planetas", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await page.goto("/no-existe");
  await expect(page.getByRole("heading", { name: "Esta página no existe" })).toBeVisible();
  await page.getByRole("link", { name: "Ir a Planetas" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1, name: "Planetas" })).toBeVisible();
});

test("mantiene el tema oscuro aunque el teléfono prefiera el claro", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/acceso");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(18, 15, 46)");
});

test("el front llega a la API por su propio dominio", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
});
