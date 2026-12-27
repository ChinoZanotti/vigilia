import { expect, open, row, sleepApi, test } from "./fixtures.ts";

test("se lee sin sesión, aunque la API no conteste, y Volver lleva a Acceso", async ({ page }) => {
  await sleepApi(page);
  // También con la barra final.
  await page.goto("/privacidad/");
  await expect(page).toHaveTitle("Privacidad · Vigilia");
  await expect(page.getByRole("heading", { name: "Qué guardamos" })).toBeVisible();
  await expect(page.getByText("App no oficial. No afiliada a Awaken Realms")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(page).toHaveURL("/acceso");
});

test("desde Acceso se abre y se vuelve", async ({ page }) => {
  await page.goto("/acceso");
  await page.getByRole("link", { name: "Privacidad" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacidad" })).toBeFocused();
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(page).toHaveURL("/acceso");
});

test("desde Ajustes se abre sin perder los filtros, y se vuelve", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  // Recién ingresado: el teléfono todavía no sabe que hubo sesión.
  await page.addInitScript(() => localStorage.setItem("vigilia:sesion", "pending"));
  await page.goto("/");
  await expect(row(page, "Pelúcido")).toBeVisible();
  await page.getByRole("button", { name: "Aterrizaje" }).click();
  await page.getByRole("link", { name: "Ajustes" }).click();
  const link = page.getByRole("link", { name: "Privacidad" });
  await expect(link).toHaveCSS("text-decoration-line", "none");
  const text = await page.locator("body").evaluate((element) => getComputedStyle(element).color);
  await expect(link).toHaveCSS("color", text);
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacidad" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Volver" })).toHaveCSS("color", text);
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(page).toHaveURL("/ajustes");
  await page.getByRole("link", { name: "Planetas" }).click();
  await expect(page.getByText("18 lugares")).toBeVisible();
});

test("si se entra directo con sesión, Volver lleva a Ajustes", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/privacidad");
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(page).toHaveURL("/ajustes");
});

test("con la letra al doble se lee entera", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/privacidad");
  await expect(page.getByRole("heading", { name: "Créditos" })).toBeVisible();
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
