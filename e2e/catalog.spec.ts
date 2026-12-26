import { expect, test } from "@playwright/test";

test("busca un lugar y limpia la búsqueda", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("72 lugares");

  const search = page.getByRole("searchbox", { name: "Buscar por lugar o sistema" });
  await search.fill("k3 569");
  await expect(page.getByRole("status")).toHaveText("4 lugares");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["K3-569"]);

  await search.fill("zzz");
  await expect(page.getByRole("heading", { name: "No hay lugares que coincidan" })).toBeVisible();
  await page.getByRole("button", { name: "Limpiar búsqueda" }).first().click();
  await expect(page.getByRole("status")).toHaveText("72 lugares");
  await expect(search).toBeFocused();
});

test("entra en 390 px con fuentes propias", async ({ page }, info) => {
  const externas: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== "http://localhost:4173") externas.push(r.url());
  });
  const bloqueos: string[] = [];
  await page.exposeFunction("avisarBloqueo", (d: string) => bloqueos.push(d));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      void (window as unknown as { avisarBloqueo: (d: string) => Promise<void> }).avisarBloqueo(e.violatedDirective);
    });
  });
  const res = await page.goto("/");
  expect(res?.headers()["content-security-policy"]).toContain("default-src 'self'");
  await page.evaluate(() => document.fonts.ready);
  const fuentes = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replaceAll('"', "")));
  expect(fuentes).toEqual(expect.arrayContaining(["Jost", "IBM Plex Mono"]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(externas).toEqual([]);
  expect(bloqueos).toEqual([]);
  await page.screenshot({ path: info.outputPath("catalogo.png") });
});

test("mantiene el tema oscuro aunque el teléfono prefiera el claro", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(18, 15, 46)");
});

test("el front llega a la API por su propio dominio", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toBe("no-store");
});
