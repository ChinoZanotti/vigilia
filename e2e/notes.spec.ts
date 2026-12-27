import type { Page } from "@playwright/test";
import { expect, mark, open, row, sleepApi, test, toast } from "./fixtures.ts";

const SAVES = "**/api/campaigns/*/places/*/notes";
const PLACE = "/lugares/s03-3";
const note = (page: Page) => page.getByRole("textbox", { name: "Tus notas" });
const foot = (page: Page) => page.locator(".foot");
const sheet = (page: Page) => page.getByRole("dialog");
/** La hoja no se abre sola mientras se escribe. */
async function resolve(page: Page) {
  await expect(foot(page)).toContainText("Sin guardar: hay dos versiones.");
  await expect(note(page)).toBeFocused();
  await expect(sheet(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Resolver" }).click();
  await expect(sheet(page)).toBeVisible();
}
const drafts = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("vigilia:nota:")).length);

test("de la fila al lugar, y de vuelta al mismo sitio", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page);
  await page.getByRole("button", { name: "Aterrizaje" }).click();
  const link = page.locator(".row .open").nth(9);
  await link.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await link.click();
  await expect(page).toHaveURL(/\/lugares\/s\d+-\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(page).toHaveURL("/");
  await expect(link).toBeFocused();
  await expect(page.getByText("18 lugares")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
});

test("el lugar muestra solo sus datos, y Volver funciona aunque se entre directo", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page, PLACE);
  await expect(page).toHaveTitle("TOI-2 C «Pelúcido» · Vigilia");
  await expect(page.getByRole("heading", { level: 1, name: "TOI-2 C" })).toBeVisible();
  await expect(page.getByText("TOI-2 · Mapa, pág. 3")).toBeVisible();
  await expect(page.getByText("Aterrizaje")).toBeVisible();
  await expect(page.getByText("Campaña: Campaña 1")).toBeVisible();
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(page).toHaveURL("/");
});

test("un lugar que no existe lo dice", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page, "/lugares/s99-9");
  await expect(page.getByRole("heading", { name: "Esta página no existe" })).toBeVisible();
});

test("marca desde el lugar y se puede deshacer", async ({ page, account }) => {
  await account.setNotes("s03-3", "Hola");
  await open(page, PLACE);
  await page.getByRole("button", { name: "Marcar como visitado" }).click();
  const visited = page.getByRole("button", { name: "Visitado. Quitar marca" });
  await expect(visited).toBeVisible();
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
  await toast(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("button", { name: "Marcar como visitado" })).toBeFocused();
  await expect.poll(() => account.visited()).toEqual([]);
  // Desmarcar no borra la nota.
  expect(await account.note("s03-3")).toBe("Hola");
});

test("marcado desde el lugar, sigue en Sin visitar al volver", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page);
  await page.getByRole("button", { name: "Sin visitar" }).click();
  await row(page, "Pelúcido").getByRole("link").click();
  await page.getByRole("button", { name: "Marcar como visitado" }).click();
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
});

test("la nota se guarda sola y aparece en la lista", async ({ page, account }) => {
  await open(page, PLACE);
  await note(page).fill("Le tocó a Ana.\nSeguimos el jueves.");
  await expect(foot(page)).toHaveText("Guardando…");
  await expect(foot(page)).toHaveText("Guardado");
  expect(await account.note("s03-3")).toBe("Le tocó a Ana.\nSeguimos el jueves.");
  expect(await drafts(page)).toBe(0);
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(row(page, "Pelúcido").getByText("Con nota")).toBeVisible();
  await page.reload();
  await row(page, "Pelúcido").getByRole("link").click();
  await expect(note(page)).toHaveValue("Le tocó a Ana.\nSeguimos el jueves.");
});

test("al salir enseguida, la nota se guarda igual", async ({ page, account }) => {
  await open(page, PLACE);
  await note(page).fill("Rápido");
  await page.getByRole("link", { name: "Volver" }).click();
  await expect.poll(() => account.note("s03-3")).toBe("Rápido");
});

test("sin conexión queda en el teléfono y se guarda al volver, aun recargando", async ({ page, context, account }) => {
  await open(page, PLACE);
  await expect(note(page)).toBeEnabled();
  await context.setOffline(true);
  await note(page).fill("Sin señal");
  await expect(foot(page)).toHaveText("Sin conexión. Queda en este teléfono.");
  expect(await drafts(page)).toBe(1);
  await context.setOffline(false);
  await expect(foot(page)).toHaveText("Guardado");
  expect(await account.note("s03-3")).toBe("Sin señal");
});

test("un borrador que quedó de antes se guarda al abrir la app, sin entrar al lugar", async ({ page, account }) => {
  await open(page, PLACE);
  await page.route(SAVES, (route) => route.abort());
  await note(page).fill("Se cerró la app");
  await expect(foot(page)).toContainText("No se pudo guardar. Tu texto sigue acá.");
  await page.unroute(SAVES);
  await page.goto("/ajustes");
  await expect.poll(() => account.note("s03-3")).toBe("Se cerró la app");
  await expect.poll(() => drafts(page)).toBe(0);
});

test("si falla, ofrece reintentar ahí y desde las otras pantallas", async ({ page, account }) => {
  await open(page, PLACE);
  await page.route(SAVES, (route) => route.abort());
  await note(page).fill("Hola");
  await expect(foot(page).getByRole("button", { name: "Reintentar" })).toBeVisible();
  await expect(page.locator(".notice")).toHaveCount(0);
  await page.getByRole("link", { name: "Volver" }).click();
  const notice = page.locator(".notice");
  await expect(notice).toContainText("La nota de TOI-2 C «Pelúcido» no se guardó. Queda en este teléfono.");
  await page.unroute(SAVES);
  await notice.getByRole("button", { name: "Reintentar" }).click();
  await expect(notice).toHaveCount(0);
  await expect.poll(() => account.note("s03-3")).toBe("Hola");
});

test("explica cuando no queda espacio para más notas", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  const error = { code: "notes_quota", message: "No queda espacio para más notas. Acortá o borrá alguna.", requestId: "1" };
  await page.route(SAVES, (route) => route.fulfill({ status: 409, json: { error } }));
  await open(page, PLACE);
  await note(page).fill("Hola");
  await expect(foot(page)).toContainText("No queda espacio para más notas.");
  await expect(note(page)).toHaveValue("Hola");
  await page.getByRole("link", { name: "Sistemas" }).click();
  await expect(page.locator(".notice")).toContainText("La nota de TOI-2 C «Pelúcido» no se guardó: no queda espacio.");
  await page.getByRole("button", { name: "Ver nota" }).click();
  await expect(page).toHaveURL(PLACE);
});

test("avisa al pasarse del máximo y no pierde el texto", async ({ page, account }) => {
  await open(page, PLACE);
  await note(page).fill("x".repeat(5_001));
  await expect(foot(page)).toContainText("Te pasaste por 1 carácter. Acortá la nota para guardarla.");
  await expect(foot(page)).toContainText("5.001 / 5.000");
  await page.reload();
  await expect(foot(page)).toContainText("Te pasaste por 1 carácter.");
  await note(page).fill("x".repeat(5_000));
  await expect(foot(page)).toContainText("Guardado");
  expect((await account.note("s03-3"))?.length).toBe(5_000);
});

for (const [choice, expected] of [
  ["Usar la de este teléfono", "Mía"],
  ["Usar la guardada", "De la tablet"],
  ["Juntar las dos", "De la tablet\n\nMía"],
] as const) {
  test(`conflicto: ${choice.toLowerCase()}`, async ({ page, account }) => {
    await open(page, PLACE);
    await expect(note(page)).toBeEnabled();
    await account.setNotes("s03-3", "De la tablet");
    await note(page).fill("Mía");
    await resolve(page);
    await expect(sheet(page)).toContainText("Hay dos versiones de tu nota");
    await expect(sheet(page)).toContainText("De la tablet");
    await sheet(page).getByRole("button", { name: choice }).click();
    await expect(note(page)).toHaveValue(expected);
    await expect.poll(() => account.note("s03-3")).toBe(expected);
    await expect.poll(() => drafts(page)).toBe(0);
  });
}

test("un conflicto se puede dejar para después y avisa desde las otras pantallas", async ({ page, account }) => {
  await open(page, PLACE);
  await expect(note(page)).toBeEnabled();
  await account.setNotes("s03-3", "De la tablet");
  await note(page).fill("Mía");
  await resolve(page);
  await sheet(page).getByRole("button", { name: "Decidir después" }).click();
  await expect(foot(page)).toContainText("Sin guardar: hay dos versiones.");
  await page.getByRole("link", { name: "Ajustes" }).click();
  const notice = page.locator(".notice");
  await expect(notice).toContainText("La nota de TOI-2 C «Pelúcido» tiene dos versiones.");
  await notice.getByRole("button", { name: "Ver nota" }).click();
  await expect(page).toHaveURL(PLACE);
  await expect(sheet(page)).toBeVisible();
  expect(await account.note("s03-3")).toBe("De la tablet");
});

test("marcar visitado no hace pisar una nota que cambió en otro dispositivo", async ({ page, account }) => {
  await open(page, PLACE);
  await expect(note(page)).toBeEnabled();
  await account.setNotes("s03-3", "De la tablet");
  // Sin la relectura, el teléfono todavía no conoce ese texto.
  await page.route("**/records", (route) => route.abort());
  await page.getByRole("button", { name: "Marcar como visitado" }).click();
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
  await note(page).fill("Mía");
  await resolve(page);
  await expect(sheet(page)).toContainText("De la tablet");
  expect(await account.note("s03-3")).toBe("De la tablet");
});

test("con la sesión vencida el texto se conserva y se guarda al volver a entrar", async ({ page, account }) => {
  await open(page, PLACE);
  await expect(note(page)).toBeEnabled();
  await account.closeSession();
  await note(page).fill("No me pierdas");
  await expect(foot(page)).toContainText("Tu sesión venció. Queda en este teléfono.");
  await expect(page.getByRole("button", { name: "Volver a entrar" })).toBeVisible();
  await page.getByRole("button", { name: "Volver a entrar" }).click();
  await expect(page.getByRole("link", { name: "Continuar con Google" })).toBeVisible();
  expect(await drafts(page)).toBe(1);
  await account.reopenSession();
  await page.goto("/acceso");
  await expect(page).toHaveURL("/");
  await expect.poll(() => account.note("s03-3")).toBe("No me pierdas");
});

test("los borradores de otra cuenta no se muestran, no se envían ni se borran", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  const foreign = "vigilia:nota:00000000-0000-4000-8000-000000000000/s03-3";
  await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ text: "Ajena", base: 0, tried: [] })), foreign);
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT") sent.push(request.url());
  });
  await page.goto("/acceso");
  await expect(page).toHaveURL("/");
  await expect(row(page, "Pelúcido").getByText("Con nota")).toHaveCount(0);
  await row(page, "Pelúcido").getByRole("link").click();
  await expect(note(page)).toBeEnabled();
  await expect(note(page)).toHaveValue("");
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL("/acceso");
  expect(sent).toEqual([]);
  expect(await page.evaluate((key) => localStorage.getItem(key), foreign)).toContain("Ajena");
});

test("cerrar sesión con una nota sin guardar pide confirmación", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await page.route(SAVES, (route) => route.abort());
  await open(page, PLACE);
  await note(page).fill("Sin guardar");
  await expect(foot(page)).toContainText("No se pudo guardar.");
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(sheet(page)).toContainText("Tenés una nota sin guardar");
  await expect(sheet(page).getByRole("button", { name: "Quedarme" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/ajustes");
  expect(await drafts(page)).toBe(1);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await sheet(page).getByRole("button", { name: "Salir y perderla" }).click();
  await expect(page).toHaveURL("/acceso");
  expect(await drafts(page)).toBe(0);
});

test("borrar una campaña borra sus borradores", async ({ page, account }) => {
  await account.addCampaign("Los martes");
  await page.route(SAVES, (route) => route.abort());
  await open(page, PLACE);
  await note(page).fill("Sin guardar");
  await expect(foot(page)).toContainText("No se pudo guardar.");
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Borrar Los martes" }).click();
  await sheet(page).getByRole("textbox").fill("Los martes");
  await sheet(page).getByRole("button", { name: "Borrar campaña" }).click();
  await expect(toast(page)).toContainText("Borraste «Los martes»");
  expect(await drafts(page)).toBe(0);
});

test("con el servidor dormido no deja escribir a ciegas", async ({ page, account }) => {
  await account.setNotes("s03-3", "Ya estaba");
  await sleepApi(page);
  await open(page, PLACE);
  await expect(foot(page)).toHaveText("Cargando tu nota…");
  await expect(note(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Cargando estado…" })).toBeDisabled();
  await page.unroute("**/api/**");
  await expect(note(page)).toHaveValue("Ya estaba");
});

test("con la letra al doble el lugar entra y el conflicto se puede resolver", async ({ page, account }) => {
  await open(page, PLACE);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expect(note(page)).toBeEnabled();
  await account.setNotes("s03-3", "De la tablet");
  await note(page).fill("Mía");
  await resolve(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await sheet(page).getByRole("button", { name: "Juntar las dos" }).click();
  await expect.poll(() => account.note("s03-3")).toBe("De la tablet\n\nMía");
});

for (const [choice, kept, lost] of [
  ["Usar la guardada", "De la tablet", "Mía"],
  ["Usar la de este teléfono", "Mía", "De la tablet"],
] as const) {
  test(`elegir mal en un conflicto se puede deshacer: ${choice.toLowerCase()}`, async ({ page, account }) => {
    await open(page, PLACE);
    await expect(note(page)).toBeEnabled();
    await account.setNotes("s03-3", "De la tablet");
    await note(page).fill("Mía");
    await resolve(page);
    await sheet(page).getByRole("button", { name: choice }).click();
    await expect.poll(() => account.note("s03-3")).toBe(kept);
    await toast(page).getByRole("button", { name: "Deshacer" }).click();
    await expect(note(page)).toHaveValue(lost);
    await expect.poll(() => account.note("s03-3")).toBe(lost);
  });
}

test("el aviso nombra la campaña si la nota es de otra, y al ir lo dice", async ({ page, account }) => {
  await open(page, PLACE);
  await expect(note(page)).toBeEnabled();
  await account.setNotes("s03-3", "De la tablet");
  await note(page).fill("Mía");
  await expect(foot(page)).toContainText("Sin guardar: hay dos versiones.");
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Nueva campaña" }).click();
  await sheet(page).getByRole("textbox").fill("Los martes");
  await sheet(page).getByRole("button", { name: "Crear" }).click();
  await expect(page.locator(".notice")).toContainText("La nota de TOI-2 C «Pelúcido» en «Campaña 1» tiene dos versiones.");
  await page.getByRole("button", { name: "Ver nota" }).click();
  await expect(toast(page)).toContainText("Ahora estás en «Campaña 1».");
  await expect(page.getByText("Campaña: Campaña 1")).toBeVisible();
});

test("cerrar sesión avisa de una nota sin guardar de otra pestaña", async ({ page, context, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page, "/ajustes");
  await expect(page.getByText("0 de 72 visitados · activa")).toBeVisible();
  const other = await context.newPage();
  await other.route(SAVES, (route) => route.abort());
  await open(other, PLACE);
  await note(other).fill("De la otra pestaña");
  await expect(foot(other)).toContainText("No se pudo guardar.");
  await page.route(SAVES, (route) => route.abort());
  // Primero intenta guardarla.
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(toast(page)).toContainText("Todavía se están guardando cambios.");
  await expect(page.locator(".notice")).toContainText("no se guardó");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(sheet(page)).toContainText("Tenés una nota sin guardar");
  await sheet(page).getByRole("button", { name: "Salir y perderla" }).click();
  await expect(page).toHaveURL("/acceso");
  await expect(other).toHaveURL("/acceso");
  expect(await drafts(page)).toBe(0);
});

test("con la sesión vencida, cerrar sesión también avisa y borra lo propio", async ({ page, account }) => {
  await open(page, PLACE);
  await expect(note(page)).toBeEnabled();
  await account.closeSession();
  await note(page).fill("Privado");
  await expect(foot(page)).toContainText("Tu sesión venció.");
  // Al recargar, la lista de campañas ya no llega.
  await page.goto("/ajustes");
  await expect(page.getByText("Tu sesión venció.")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await sheet(page).getByRole("button", { name: "Salir y perderla" }).click();
  await expect(page).toHaveURL("/acceso");
  expect(await drafts(page)).toBe(0);
});

test("sin conexión y sin datos no dice que está cargando", async ({ page, context, account }) => {
  expect(account.campaign.visited).toBe(0);
  await sleepApi(page);
  await open(page);
  await expect(page.getByText("72 lugares")).toBeVisible();
  await context.setOffline(true);
  await row(page, "Pelúcido").getByRole("link").click();
  await expect(foot(page)).toHaveText("Sin conexión. Tu nota se carga cuando vuelva.");
});

test("si no se puede escribir en el teléfono, no promete que quedó", async ({ page, context, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page, PLACE);
  await expect(note(page)).toBeEnabled();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Lleno", "QuotaExceededError");
    };
  });
  await context.setOffline(true);
  await note(page).fill("Hola");
  await expect(foot(page)).toHaveText("No se pudo guardar ni en este teléfono. No cierres la app.");
});

test("la caja crece con el texto, sin tapar la pantalla", async ({ page, account }) => {
  await account.setNotes("s03-3", "Una línea");
  await open(page, "/lugares/s03-3");
  const box = page.getByRole("textbox", { name: "Tus notas" });
  await expect(box).toHaveValue("Una línea");
  const height = async () => (await box.boundingBox())?.height ?? 0;
  const short = await height();
  await box.fill("línea\n".repeat(10));
  await expect.poll(height).toBeGreaterThan(short + 40);
  await box.fill("línea\n".repeat(200));
  await expect.poll(height).toBeCloseTo(422, 0);
});
