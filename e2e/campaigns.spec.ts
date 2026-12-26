import type { Page } from "@playwright/test";
import { expect, mark, open, sleepApi, test, toast } from "./fixtures.ts";

const selector = (page: Page, name: string) => page.getByRole("button", { name: `Campaña activa: ${name}. Cambiar` });
const sheet = (page: Page) => page.getByRole("dialog");
const field = (page: Page) => sheet(page).getByRole("textbox");

test("cambia de campaña y la recuerda al recargar", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await account.addCampaign("Los martes");
  await page.addInitScript((id) => {
    if (!sessionStorage.getItem("listo")) localStorage.setItem("vigilia:campana", id);
    sessionStorage.setItem("listo", "1");
  }, account.campaign.id);
  await open(page);
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
  await selector(page, "Campaña 1").click();
  await expect(sheet(page).getByRole("button", { name: "Campaña 1" })).toHaveAttribute("aria-current", "true");
  await sheet(page).getByRole("button", { name: "Los martes" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(selector(page, "Los martes")).toBeFocused();
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(selector(page, "Los martes")).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
});

test("crea una campaña, que pasa a ser la activa", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await open(page);
  await selector(page, "Campaña 1").click();
  await page.getByRole("button", { name: "Nueva campaña" }).click();
  await expect(field(page)).toBeFocused();
  await field(page).fill("   ");
  await page.keyboard.press("Enter");
  await expect(sheet(page).getByRole("alert")).toHaveText("Escribí un nombre.");
  await field(page).fill("Los martes");
  await page.keyboard.press("Enter");
  await expect(toast(page)).toContainText("Creaste «Los martes». Ya es tu campaña activa.");
  await expect(selector(page, "Los martes")).toBeVisible();
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "false");
  await mark(page, "Cuboide").click();
  await expect(mark(page, "Cuboide")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
});

test("si crear falla, el nombre escrito no se pierde", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await page.getByRole("button", { name: "Nueva campaña" }).click();
  await field(page).fill("Los martes");
  await sleepApi(page);
  await sheet(page).getByRole("button", { name: "Crear" }).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("El servidor no respondió. Fijate si se creó antes de probar de nuevo.");
  await expect(field(page)).toHaveValue("Los martes");
  await page.unroute("**/api/**");
  await sheet(page).getByRole("button", { name: "Crear" }).click();
  await expect(page.getByRole("button", { name: "Borrar Los martes" })).toBeVisible();
});

test("con diez campañas no ofrece crear otra", async ({ page, account }) => {
  for (let i = 2; i <= 10; i++) await account.addCampaign(`Campaña ${i}`);
  await open(page, "/ajustes");
  await expect(page.getByText("Llegaste al máximo de 10 campañas.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Nueva campaña" })).toHaveCount(0);
});

test("cambia el nombre", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await page.getByRole("button", { name: "Cambiar nombre de Campaña 1" }).click();
  await expect(field(page)).toHaveValue("Campaña 1");
  await field(page).fill("Los jueves");
  await sheet(page).getByRole("button", { name: "Guardar" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cambiar nombre de Los jueves" })).toBeFocused();
});

test("borrar exige el nombre y avisa a cuál campaña se pasa", async ({ page, account }) => {
  await account.addCampaign("Los martes");
  await account.addCampaign("Expedición");
  await open(page, "/ajustes");
  await page.getByRole("button", { name: "Borrar Expedición" }).click();
  await expect(sheet(page).getByRole("button", { name: "Cancelar" })).toBeFocused();
  const confirm = sheet(page).getByRole("button", { name: "Borrar campaña" });
  await expect(confirm).toBeDisabled();
  await field(page).fill("expedicion");
  await expect(confirm).toBeDisabled();
  await field(page).fill("expedición ");
  await confirm.click();
  await expect(toast(page)).toContainText("Borraste «Expedición». Ahora estás en «Los martes».");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.getByRole("button", { name: "Borrar Expedición" })).toHaveCount(0);
  await expect(page.getByText("0 de 72 visitados · activa")).toBeVisible();
});

test("Escape cierra la hoja sin borrar", async ({ page, account }) => {
  await account.addCampaign("Los martes");
  await open(page, "/ajustes");
  const trash = page.getByRole("button", { name: "Borrar Los martes" });
  await trash.click();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(trash).toBeFocused();
});

test("la última campaña no se puede borrar y se explica cómo empezar de cero", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await expect(page.getByText("Para empezar de cero, creá otra campaña.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Borrar (?!mi cuenta)/ })).toHaveCount(0);
});

test("si la activa se borró desde otro dispositivo, avisa y pasa a la más nueva", async ({ page, account }) => {
  const gone = await account.addCampaign("Los martes");
  await account.addCampaign("Los jueves");
  await page.addInitScript((id) => localStorage.setItem("vigilia:campana", id), gone.id);
  await open(page);
  await expect(selector(page, "Los martes")).toBeVisible();
  await expect(mark(page, "Pelúcido")).toBeEnabled();
  await account.removeCampaign(gone.id);
  // Se entera al querer marcar.
  await mark(page, "Pelúcido").click();
  await expect(selector(page, "Los jueves")).toBeVisible();
  await expect(toast(page)).toContainText("La campaña que tenías abierta ya no existe. Ahora estás en «Los jueves».");
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "false");
});

test("cierra la sesión en el servidor y no deja datos en el teléfono", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await page.goto("/acceso");
  await expect(selector(page, "Campaña 1")).toBeVisible();
  await page.getByRole("link", { name: "Ajustes" }).click();
  await expect(page.getByText("App no oficial. No afiliada a Awaken Realms")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL("/acceso");
  await expect(page.getByRole("link", { name: "Continuar con Google" })).toBeVisible();
  expect((await page.request.get("/api/campaigns")).status()).toBe(401);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  await page.goBack();
  await expect(page).toHaveURL("/acceso");
});

test("si no se puede cerrar la sesión, lo dice y sigue adentro", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await expect(page.getByText("0 de 72 visitados · activa")).toBeVisible();
  await sleepApi(page);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(toast(page)).toContainText("No pudimos cerrar la sesión. Probá de nuevo.");
  await expect(page).toHaveURL("/ajustes");
});

for (const path of ["/", "/sistemas", "/ajustes"]) {
  test(`con la letra al doble no se corta nada en ${path}`, async ({ page, account }) => {
    await account.addCampaign("Una campaña con un nombre bastante largo");
    await open(page, path);
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const box = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      header: (document.querySelector("header")?.offsetHeight ?? 0) / innerHeight,
      cut: [...document.querySelectorAll("nav a, .btn, .chip")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    }));
    expect(box.overflow).toBeLessThanOrEqual(0);
    expect(box.header).toBeLessThan(0.35);
    expect(box.cut).toEqual([]);
  });
}

test("Cancelar en Nueva campaña vuelve a la lista", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page);
  await selector(page, "Campaña 1").click();
  await page.getByRole("button", { name: "Nueva campaña" }).click();
  await sheet(page).getByRole("button", { name: "Cancelar" }).click();
  await expect(sheet(page).getByRole("heading", { name: "Tus campañas" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(selector(page, "Campaña 1")).toBeFocused();
});

test("la hoja explica la demora y la falta de conexión", async ({ page, context, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await page.getByRole("button", { name: "Nueva campaña" }).click();
  await field(page).fill("Los martes");
  await context.setOffline(true);
  await sheet(page).getByRole("button", { name: "Crear" }).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("Sin conexión. Probá cuando vuelva.");
  await expect(field(page)).not.toHaveAttribute("aria-invalid");
  await context.setOffline(false);

  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/api/campaigns", async (route) => {
    await held;
    await route.continue();
  });
  await sheet(page).getByRole("button", { name: "Crear" }).click();
  await expect(sheet(page).getByText("El servidor está despertando, puede tardar un minuto.")).toBeVisible();
  release();
  await expect(sheet(page)).toHaveCount(0);
});

test("al borrar se distingue entre campañas con el mismo nombre", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await account.addCampaign("Campaña 1");
  await open(page, "/ajustes");
  await page.getByRole("button", { name: "Borrar Campaña 1" }).first().click();
  await expect(sheet(page)).toContainText("Tiene 1 de 72 visitados");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Borrar Campaña 1" }).last().click();
  await expect(sheet(page)).toContainText("Es la activa. Tiene 0 de 72 visitados");
});

test("cerrar sesión en una pestaña vacía las demás", async ({ page, context, account }) => {
  await account.setVisited("s03-3");
  await page.goto("/acceso");
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
  const other = await context.newPage();
  await other.goto("/ajustes");
  await expect(other.getByText("1 de 72 visitados · activa")).toBeVisible();
  await other.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(other).toHaveURL("/acceso");
  await expect(page).toHaveURL("/acceso");
  await expect(page.getByRole("link", { name: "Continuar con Google" })).toBeVisible();
});

test("no cierra la sesión mientras viaja una marca", async ({ page, account }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/api/campaigns/*/places/*/visited", async (route) => {
    await held;
    await route.continue();
  });
  await open(page);
  await mark(page, "Pelúcido").click();
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(toast(page)).toContainText("Todavía se están guardando cambios.");
  await expect(page).toHaveURL("/ajustes");
  release();
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
  await expect(page.getByText("1 de 72 visitados · activa")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL("/acceso");
});

test("con la letra al doble se lee el nombre de la campaña y el grupo no queda tapado", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/sistemas");
  await expect(selector(page, "Campaña 1")).toBeVisible();
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const cut = await page.locator(".campaign span").evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(cut).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "K3-569" }).click();
  const heading = page.getByRole("heading", { level: 2, name: "K3-569" });
  await expect(heading).toBeFocused();
  const header = (await page.locator("header").boundingBox())?.height ?? Infinity;
  expect((await heading.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(header);
});

for (const size of ["100%", "200%"]) {
  test(`el teclado del celular no tapa la hoja, con letra al ${size}`, async ({ page, account }) => {
    await account.addCampaign("Los martes");
    // Chrome de escritorio no abre un teclado: se imita lo que informa el teléfono.
    await page.addInitScript(() => {
      const view = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
      Object.defineProperty(window, "visualViewport", { value: view });
    });
    await open(page, "/ajustes");
    await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
    await page.getByRole("button", { name: "Borrar Los martes" }).click();
    await field(page).click();
    const keyboard = 340;
    const visible = await page.evaluate((height) => {
      const view = window.visualViewport as unknown as { height: number } & EventTarget;
      view.height = innerHeight - height;
      view.dispatchEvent(new Event("resize"));
      return view.height;
    }, keyboard);
    // Termina la animación de entrada.
    await page.waitForTimeout(400);
    const box = async (target: ReturnType<typeof field>) => (await target.boundingBox()) ?? { y: -1, height: Infinity };
    const [hoja, input] = [await box(sheet(page)), await box(field(page))];
    expect(hoja.y).toBeGreaterThanOrEqual(0);
    expect(hoja.y + hoja.height).toBeLessThanOrEqual(visible + 1);
    expect(input.y).toBeGreaterThanOrEqual(hoja.y);
    expect(input.y + input.height).toBeLessThanOrEqual(visible);
    if (size === "100%") {
      const button = await box(sheet(page).getByRole("button", { name: "Borrar campaña" }));
      expect(button.y + button.height).toBeLessThanOrEqual(visible);
    }
    // Al cerrarse el teclado vuelve a su lugar.
    await page.evaluate(() => {
      const view = window.visualViewport as unknown as { height: number } & EventTarget;
      view.height = innerHeight;
      view.dispatchEvent(new Event("resize"));
    });
    const after = await box(sheet(page));
    expect(after.y + after.height).toBeGreaterThan(visible + keyboard - 2);
  });
}
