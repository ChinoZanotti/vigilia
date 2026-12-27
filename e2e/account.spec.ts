import { readFile } from "node:fs/promises";
import type { Page, Route } from "@playwright/test";
import { expect, open, sleepApi, test, toast } from "./fixtures.ts";

const SAVES = "**/api/campaigns/*/places/*/notes";
const note = (page: Page) => page.getByRole("textbox", { name: "Tus notas" });
const sheet = (page: Page) => page.getByRole("dialog");
const exportRow = (page: Page) => page.getByRole("button", { name: "Exportar mis datos" });
const confirm = (page: Page) => sheet(page).getByRole("button", { name: "Borrar cuenta" });
async function openSheet(page: Page) {
  await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
  await expect(sheet(page).getByRole("button", { name: "Cancelar" })).toBeFocused();
}
async function fileFrom(page: Page, press: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent("download"), press()]);
  expect(download.suggestedFilename()).toMatch(/^vigilia-\d{4}-\d\d-\d\d\.csv$/);
  return readFile(await download.path(), "utf8");
}

test("exporta un archivo con todas las campañas", async ({ page, account }) => {
  await account.setDone("s03-3");
  await account.setNotes("s03-3", "Volver con «Ana»;\nya");
  await account.addCampaign("Los martes");
  await open(page, "/ajustes");
  const csv = await fileFrom(page, () => exportRow(page).click());
  expect(csv).toContain('"TOI-2 C «Pelúcido»";"sí";"sí";"Volver con «Ana»;\nya"');
  expect(csv).toContain('"Los martes"');
  await expect(toast(page)).toContainText(/Archivo listo: vigilia-.+\.csv/);
});

test("antes de exportar guarda lo que falta", async ({ page, account }) => {
  await open(page, "/lugares/s03-3");
  let failing = true;
  await page.route(SAVES, (route) => (failing ? route.abort() : route.continue()));
  await note(page).fill("Recién escrita");
  await expect(page.locator(".foot")).toContainText("No se pudo guardar.");
  await page.getByRole("link", { name: "Ajustes" }).click();
  failing = false;
  expect(await fileFrom(page, () => exportRow(page).click())).toContain("Recién escrita");
  expect(await account.note("s03-3")).toBe("Recién escrita");
});

test("si una nota no se puede guardar, exporta igual y avisa que falta", async ({ page, account }) => {
  await account.setVisited("s03-2");
  await page.route(SAVES, (route) => route.abort());
  await open(page, "/lugares/s03-3");
  await note(page).fill("Trabada");
  await expect(page.locator(".foot")).toContainText("No se pudo guardar.");
  await page.getByRole("link", { name: "Ajustes" }).click();
  const csv = await fileFrom(page, () => exportRow(page).click());
  expect(csv).toContain("TOI-2 B");
  expect(csv).not.toContain("Trabada");
  await expect(toast(page)).toContainText("Archivo listo, pero le falta una nota sin guardar.");
});

test("si no se puede exportar, lo dice", async ({ page, context, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await expect(page.getByText("0 de 72 visitados · activa")).toBeVisible();
  await context.setOffline(true);
  await exportRow(page).click();
  await expect(toast(page)).toContainText("Sin conexión. Probá cuando vuelva.");
  await context.setOffline(false);
  await account.closeSession();
  await exportRow(page).click();
  await expect(toast(page)).toContainText("Tu sesión venció. Entrá de nuevo para exportar.");
});

test("borra la cuenta después de escribir «borrar» y no deja nada en el teléfono", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await account.addCampaign("Los martes");
  await open(page, "/ajustes");
  await expect(page.getByText("1 de 72 visitados")).toBeVisible();
  await openSheet(page);
  await expect(sheet(page)).toContainText("Se borran tus 2 campañas, con lo que visitaste y tus notas, y se cierra la sesión en todos tus dispositivos.");
  expect(await fileFrom(page, () => sheet(page).getByRole("button", { name: "Exportar antes" }).click())).toContain("Pelúcido");
  await expect(sheet(page).getByText(/Archivo listo/)).toBeVisible();
  await expect(confirm(page)).toBeDisabled();
  await sheet(page).getByRole("textbox").fill("Borrar ");
  await confirm(page).click();
  await expect(page).toHaveURL("/acceso");
  await expect(page.getByText("Borramos tu cuenta.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continuar con Google" })).toBeVisible();
  expect((await page.request.get("/api/me")).status()).toBe(401);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  // La misma persona vuelve a entrar y empieza de cero.
  await account.reopenSession();
  await page.goto("/acceso");
  await page.getByRole("link", { name: "Ajustes" }).click();
  await expect(page.getByText("0 de 72 visitados · activa")).toBeVisible();
  await expect(page.getByText("Los martes")).toHaveCount(0);
});

test("borrar la cuenta borra también los borradores y vacía las otras pestañas", async ({ page, context, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  // En todo el teléfono: si no, la otra pestaña la guardaría.
  await context.route(SAVES, (route) => route.abort());
  await open(page, "/lugares/s03-3");
  await note(page).fill("Sin guardar");
  await expect(page.locator(".foot")).toContainText("No se pudo guardar.");
  const other = await context.newPage();
  await other.goto("/ajustes");
  await expect(other.getByText("0 de 72 visitados · activa")).toBeVisible();
  await page.getByRole("link", { name: "Ajustes" }).click();
  await openSheet(page);
  await expect(sheet(page)).toContainText("también las que no se guardaron");
  await sheet(page).getByRole("textbox").fill("borrar");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/acceso");
  await expect(other).toHaveURL("/acceso");
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test("con el tope de uso del día se explica, la nota queda en el teléfono y la cuenta se puede borrar", async ({ page, account }) => {
  const message = "Vigilia llegó al tope de uso de hoy. Probá de nuevo en unas 5 horas.";
  // Como la API: solo quedan afuera la lista de campañas y el borrado de la cuenta.
  const block = (route: Route) => route.fulfill({ status: 429, json: { error: { code: "rate_limited", message, requestId: "1" } } });
  await open(page, "/lugares/s03-3");
  await note(page).fill("Nota del tope");
  await page.route("**/api/campaigns/**", block);
  await expect(page.locator(".notes")).toContainText(`${message} Tu texto queda en este teléfono.`);
  expect(await page.evaluate(() => Object.values(localStorage).join())).toContain("Nota del tope");
  await page.reload();
  await expect(page.getByText(message).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Estado no disponible" })).toBeDisabled();
  expect(await account.note("s03-3")).not.toBe("Nota del tope");

  await page.goto("/ajustes");
  await openSheet(page);
  await sheet(page).getByRole("textbox").fill("borrar");
  await confirm(page).click();
  await expect(page).toHaveURL("/acceso");
});

test("si se perdió la respuesta, reintentar reconoce que ya se borró", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await expect(page.getByText("0 de 72 visitados · activa")).toBeVisible();
  await page.route("**/api/me", async (route) => {
    if (route.request().method() !== "DELETE") return route.continue();
    await route.fetch();
    return route.abort();
  });
  await openSheet(page);
  await sheet(page).getByRole("textbox").fill("borrar");
  await confirm(page).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("No sabemos si llegó a borrarse. Probá de nuevo.");
  await confirm(page).click();
  await expect(page).toHaveURL("/acceso");
  await expect(page.getByText("Borramos tu cuenta.")).toBeVisible();
});

test("una sesión vencida o el servidor dormido no se confunden con una cuenta borrada", async ({ page, account }) => {
  await open(page, "/ajustes");
  await expect(page.getByText("0 de 72 visitados · activa")).toBeVisible();
  await openSheet(page);
  await sheet(page).getByRole("textbox").fill("borrar");
  await sleepApi(page);
  await confirm(page).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("El servidor no responde. Probá en un minuto.");
  await page.unroute("**/api/**");
  await account.closeSession();
  await confirm(page).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("Tu sesión venció. Entrá de nuevo para borrar la cuenta.");
  await expect(page).toHaveURL("/ajustes");
  await account.reopenSession();
  expect((await page.request.get("/api/me")).status()).toBe(200);
});

test("con la letra al doble la hoja de borrar entra y se puede usar", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await openSheet(page);
  expect(await sheet(page).evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
  await sheet(page).getByRole("textbox").fill("borrar");
  await confirm(page).scrollIntoViewIfNeeded();
  await expect(confirm(page)).toBeInViewport();
});

test("si no llegó a borrarse y la sesión se cerró por otro lado, no dice que se borró ni pierde la nota", async ({ page, context, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await context.route(SAVES, (route) => route.abort());
  await open(page, "/lugares/s03-3");
  await note(page).fill("Sin guardar");
  await expect(page.locator(".foot")).toContainText("No se pudo guardar.");
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.route("**/api/me", (route) => (route.request().method() === "DELETE" ? route.abort() : route.continue()));
  await openSheet(page);
  await sheet(page).getByRole("textbox").fill("borrar");
  await confirm(page).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("No sabemos si llegó a borrarse. Probá de nuevo.");
  await page.keyboard.press("Escape");
  await account.closeSession();
  await openSheet(page);
  await sheet(page).getByRole("textbox").fill("borrar");
  await confirm(page).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("Tu sesión se cerró. Entrá de nuevo para ver si la cuenta se borró.");
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("vigilia:nota:")).length)).toBe(1);
});

test("no borra si la sesión pasó a ser de otra cuenta", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page, "/ajustes");
  await expect(page.getByText("0 de 72 visitados · activa")).toBeVisible();
  const other = [{ ...account.campaign, id: "00000000-0000-4000-8000-000000000000" }];
  await page.route("**/api/campaigns", (route) => route.fulfill({ json: { campaigns: other } }));
  await openSheet(page);
  await sheet(page).getByRole("textbox").fill("borrar");
  await confirm(page).click();
  await expect(sheet(page).getByRole("alert")).toHaveText("La sesión cambió. Recargá la página y probá de nuevo.");
  expect((await page.request.get("/api/me")).status()).toBe(200);
});

test("si se cierra la hoja mientras exporta, el resultado se avisa igual", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/api/me/export", async (route) => {
    await held;
    await route.continue();
  });
  await open(page, "/ajustes");
  await openSheet(page);
  await sheet(page).getByRole("button", { name: "Exportar antes" }).click();
  await expect(sheet(page).getByText("El servidor está despertando, puede tardar un minuto.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /^Preparando/ })).toBeVisible();
  release();
  await expect(toast(page)).toContainText("Archivo listo");
});
