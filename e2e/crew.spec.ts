import { readFile } from "node:fs/promises";
import type { Page, Route } from "@playwright/test";
import { expect, open, sleepApi, test, toast } from "./fixtures.ts";

const CREW = "**/api/campaigns/*/crew";
const PRIORITY = "**/api/campaigns/*/priorities/*";
const sheet = (page: Page) => page.getByRole("dialog");
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.getByRole("article", { name });
const failure = (route: Route, status: number, code: string, message = "Algo salió mal.") =>
  route.fulfill({ status, json: { error: { code, message, requestId: "1" } } });

/** Elige cartas en la hoja que se abre sola. */
async function compare(page: Page, ...names: string[]) {
  await open(page, "/tripulacion/reclutas");
  for (const name of names) await sheet(page).getByRole("button", { name }).click();
  await sheet(page).getByRole("button", { name: `Comparar (${names.length})` }).click();
}
async function recruit(page: Page, name: string, section: string) {
  await card(page, name).getByRole("button", { name: /^Reclutar/ }).click();
  await sheet(page).getByRole("button", { name: section }).click();
  await sheet(page).getByRole("button", { name: "Reclutar", exact: true }).click();
}

test("compara las cartas que salieron, recluta y deshace", async ({ page, account }) => {
  await account.addMember({ abilityId: "h09", section: "security" });
  await open(page, "/tripulacion");
  await page.getByRole("link", { name: "Salieron Reclutas" }).click();
  // Entra a elegir y sin abrir el teclado.
  await expect(sheet(page).getByRole("heading", { name: "¿Qué Habilidades salieron?" })).toBeFocused();
  await expect(sheet(page).getByRole("button", { name: "Comparar" })).toBeDisabled();
  await sheet(page).getByRole("searchbox").fill("abnegada");
  await sheet(page).getByRole("searchbox").press("Enter");
  await sheet(page).getByRole("button", { name: "Abnegado/a" }).click();
  await sheet(page).getByRole("searchbox").fill("");
  await sheet(page).getByRole("button", { name: account.ability("h09") }).click();
  await sheet(page).getByRole("button", { name: "Comparar (2)" }).click();

  await expect(card(page, account.ability("h09"))).toContainText(/Seguridad\s*1/);
  await recruit(page, "Abnegado/a", "Ciencia");
  await expect(toast(page)).toContainText("Reclutaste para Ciencia: Abnegado/a");
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*1/);
  await expect.poll(() => account.crew()).toHaveLength(2);
  // Pueden salir dos cartas iguales: la tarjeta sigue disponible.
  await recruit(page, "Abnegado/a", "Ciencia");
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*2/);
  await expect.poll(() => account.crew()).toHaveLength(3);
  await button(page, "Deshacer").click();
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*1/);
  await expect.poll(() => account.crew()).toHaveLength(2);

  // Las cartas elegidas se conservan al salir y volver.
  await page.getByRole("link", { name: "Planetas" }).click();
  await page.getByRole("link", { name: "Tripulación" }).click();
  await page.getByRole("link", { name: "Salieron Reclutas" }).click();
  await expect(card(page, "Abnegado/a")).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
});

test("al reclutar hay que elegir la Sección y se entra en Escalafón 1", async ({ page, account }) => {
  expect(await account.crew()).toEqual([]);
  await compare(page, "Abnegado/a");
  await card(page, "Abnegado/a").getByRole("button", { name: /^Reclutar/ }).click();
  await expect(sheet(page).getByRole("button", { name: "Reclutar", exact: true })).toBeDisabled();
  await expect(sheet(page).getByText("Escalafón")).toHaveCount(0);
  await sheet(page).getByRole("button", { name: "Ciencia" }).click();
  await sheet(page).getByRole("button", { name: "Reclutar", exact: true }).click();
  await expect.poll(() => account.crew()).toMatchObject([{ section: "science", rank: 1 }]);
});

test("agrega, cambia y quita un tripulante, y cada cosa se deshace", async ({ page, account }) => {
  await open(page, "/tripulacion");
  await expect(page.getByRole("heading", { name: "Todavía no cargaste tripulantes" })).toBeVisible();
  await button(page, "Agregar").click();
  await sheet(page).getByRole("button", { name: "Abnegado/a" }).click();
  await sheet(page).getByRole("button", { name: "Ingeniería" }).click();
  await sheet(page).getByRole("button", { name: "3" }).click();
  await sheet(page).getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(toast(page)).toContainText("Agregaste a Ingeniería: Abnegado/a");
  const member = page.getByRole("button", { name: /^Abnegado\/a/ });
  await expect(member).toContainText("Escalafón 3");
  await expect.poll(() => account.crew()).toMatchObject([{ abilityId: "h01", section: "engineering", rank: 3 }]);
  const [{ id } = { id: "" }] = await account.crew();

  await member.click();
  await sheet(page).getByRole("button", { name: "Ciencia" }).click();
  await sheet(page).getByRole("button", { name: "Guardar" }).click();
  await expect(toast(page)).toContainText("Guardaste el cambio: Abnegado/a");
  await expect.poll(() => account.crew()).toMatchObject([{ id, section: "science", rank: 3 }]);
  await button(page, "Deshacer").click();
  await expect.poll(() => account.crew()).toMatchObject([{ id, section: "engineering", rank: 3 }]);

  await member.click();
  await button(page, "Quitar de la tripulación").click();
  await expect(toast(page)).toContainText("Quitaste de Ingeniería: Abnegado/a");
  await expect.poll(() => account.crew()).toEqual([]);
  await button(page, "Deshacer").click();
  await expect(member).toBeVisible();
  await expect.poll(() => account.crew()).toMatchObject([{ id, section: "engineering", rank: 3 }]);
});

test("pone y saca prioridades, que valen para todas las campañas", async ({ page, account }) => {
  await account.addCampaign("Los martes");
  await open(page, "/tripulacion/habilidades");
  await expect(page.getByText("33 Habilidades")).toBeVisible();
  const priority = page.getByRole("group", { name: "Prioridad de Abnegado/a" });
  await priority.getByRole("button", { name: "La busco" }).click();
  await expect.poll(() => account.priorities()).toEqual([{ abilityId: "h01", priority: "wanted" }]);
  await button(page, "La busco").and(page.locator(".chip")).click();
  await expect(page.getByText("1 Habilidad", { exact: true })).toBeVisible();
  // Tocar la elegida la quita, y la fila sigue ahí hasta cambiar de filtro.
  await priority.getByRole("button", { name: "La busco" }).click();
  await expect.poll(() => account.priorities()).toEqual([]);
  await expect(priority).toBeVisible();
  await button(page, "Todas").click();
  await page.getByRole("searchbox").fill("Dinámique");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Dinámico/a"]);
  await page.getByRole("searchbox").fill("zzz");
  await button(page, "Limpiar búsqueda").last().click();
  await expect(page.getByText("33 Habilidades")).toBeVisible();
});

test("filtra las que no están en la tripulación", async ({ page, account }) => {
  await account.addMember({ abilityId: "h01", section: "recon" });
  await open(page, "/tripulacion/habilidades");
  await button(page, "No está en tu tripulación").click();
  await expect(page.getByText("32 Habilidades")).toBeVisible();
});

test("si no se guarda, vuelve atrás y reintenta sin duplicar", async ({ page, account }) => {
  await compare(page, "Abnegado/a");
  // Llega a guardarse, pero la respuesta se pierde.
  await page.route(CREW, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await failure(route, 500, "internal");
  });
  const reread = page.waitForResponse((response) => response.url().endsWith("/crew") && response.request().method() === "GET");
  await recruit(page, "Abnegado/a", "Ciencia");
  await expect(toast(page)).toContainText("No se pudo guardar: Abnegado/a.");
  await reread;
  // Al releer se ve que sí había llegado: no queda nada por reintentar.
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*1/);
  await expect(page.locator(".notice")).toHaveCount(0);
  await page.unroute(CREW);
  await toast(page).getByRole("button", { name: "Reintentar" }).click();
  expect(await account.crew()).toHaveLength(1);
});

test("un guardado que falla queda en el aviso con Reintentar", async ({ page, account }) => {
  await open(page, "/tripulacion/habilidades");
  await page.route(PRIORITY, (route) => failure(route, 500, "internal"));
  const wanted = page.getByRole("group", { name: "Prioridad de Abnegado/a" }).getByRole("button", { name: "La busco" });
  await wanted.click();
  await expect(page.locator(".notice")).toContainText("No se pudo guardar la prioridad: Abnegado/a.");
  await expect(wanted).toHaveAttribute("aria-pressed", "false");
  await page.unroute(PRIORITY);
  await page.locator(".notice").getByRole("button", { name: "Reintentar" }).click();
  await expect(wanted).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => account.priorities()).toHaveLength(1);
});

test("volver a reclutar a mano lo que falló no deja un repetido por reintentar", async ({ page, account }) => {
  await compare(page, "Abnegado/a");
  await page.route(CREW, (route) => (route.request().method() === "POST" ? failure(route, 429, "rate_limited", "Hiciste muchos cambios.") : route.continue()));
  await recruit(page, "Abnegado/a", "Ciencia");
  await expect(page.locator(".notice")).toContainText("No se pudo guardar: Abnegado/a.");
  await page.unroute(CREW);
  await recruit(page, "Abnegado/a", "Ciencia");
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*1/);
  await expect.poll(() => account.crew()).toHaveLength(1);
});

test("si en otra ventana entró otra cuenta, no se tocan sus prioridades", async ({ page, account }) => {
  await open(page, "/tripulacion/habilidades");
  const wanted = page.getByRole("group", { name: "Prioridad de Abnegado/a" }).getByRole("button", { name: "La busco" });
  await expect(wanted).toBeEnabled();
  const other = await account.switchAccount();
  const saved = page.waitForResponse((response) => response.request().method() === "PUT");
  await wanted.click();
  expect((await saved).status()).toBe(404);
  await expect(wanted).toHaveAttribute("aria-pressed", "false");
  expect(await account.priorities(other)).toEqual([]);
});

test("un aviso de una nota no tapa que falló la tripulación", async ({ page, account }) => {
  expect(await account.crew()).toEqual([]);
  await page.route("**/api/campaigns/*/places/*/notes", (route) => route.abort());
  await open(page, "/lugares/s03-3");
  await page.getByRole("textbox", { name: "Tus notas" }).fill("Trabada");
  await expect(page.locator(".foot")).toContainText("No se pudo guardar.");
  await page.route(CREW, (route) => failure(route, 429, "rate_limited", "Hiciste muchas lecturas."));
  await page.getByRole("link", { name: "Tripulación" }).click();
  await expect(page.locator(".notice")).toContainText("Hiciste muchas lecturas.");
});

test("el buscador de la hoja no se mueve al filtrar", async ({ page, account }) => {
  expect(await account.crew()).toEqual([]);
  await open(page, "/tripulacion/reclutas");
  const search = sheet(page).getByRole("searchbox");
  const place = async () => (await search.boundingBox())?.y;
  await expect(sheet(page).getByRole("heading")).toBeFocused();
  await page.waitForTimeout(400);
  const before = await place();
  await search.fill("abnegada");
  await expect(sheet(page).getByRole("listitem")).toHaveCount(1);
  expect(await place()).toBe(before);
  const [frame, actions] = await Promise.all([sheet(page).boundingBox(), sheet(page).locator(".actions").boundingBox()]);
  expect(Math.round((actions?.y ?? 0) + (actions?.height ?? 0))).toBe(Math.round((frame?.y ?? 0) + (frame?.height ?? 0)));
});

test("deshacer un alta que todavía viaja la quita después", async ({ page, account }) => {
  await compare(page, "Abnegado/a");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(CREW, async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  const removed = page.waitForResponse((response) => response.request().method() === "DELETE");
  await recruit(page, "Abnegado/a", "Ciencia");
  await button(page, "Deshacer").click();
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*0/);
  release();
  expect((await removed).status()).toBe(204);
  expect(await account.crew()).toEqual([]);
});

test("cambiar a quien ya se quitó en otro dispositivo lo dice y no lo revive", async ({ page, account }) => {
  const id = await account.addMember({ abilityId: "h01", section: "recon" });
  await open(page, "/tripulacion");
  await page.getByRole("button", { name: /^Abnegado\/a/ }).click();
  await account.removeMember(id);
  await sheet(page).getByRole("button", { name: "Ciencia" }).click();
  await sheet(page).getByRole("button", { name: "Guardar" }).click();
  await expect(toast(page)).toContainText("Ya no está en tu tripulación: Abnegado/a");
  await expect(page.getByRole("heading", { name: "Todavía no cargaste tripulantes" })).toBeVisible();
});

test("explica el tope con el mensaje del servidor", async ({ page, account }) => {
  expect(await account.crew()).toEqual([]);
  await compare(page, "Abnegado/a");
  await page.route(CREW, (route) => (route.request().method() === "POST" ? failure(route, 409, "crew_limit", "Llegaste al máximo.") : route.continue()));
  await recruit(page, "Abnegado/a", "Ciencia");
  await expect(toast(page)).toContainText("Llegaste al máximo.");
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*0/);
});

test("con el servidor dormido se pueden elegir cartas y nunca se ven ceros", async ({ page, account }) => {
  expect(await account.crew()).toEqual([]);
  await sleepApi(page);
  await compare(page, "Abnegado/a");
  await expect(card(page, "Abnegado/a")).toContainText("Prioridad sin cargar");
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*—/);
  await expect(card(page, "Abnegado/a").getByRole("button")).toBeDisabled();
  await expect(page.locator(".notice")).toContainText("Despertando el servidor");
  await page.unrouteAll();
  await page.locator(".notice").getByRole("button", { name: "Reintentar" }).click();
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*0/);
});

test("sin conexión, la hoja abierta dice por qué no guarda", async ({ page, context, account }) => {
  await account.addMember({ abilityId: "h01", section: "recon" });
  await open(page, "/tripulacion");
  await page.getByRole("button", { name: /^Abnegado\/a/ }).click();
  await context.setOffline(true);
  await expect(sheet(page).getByRole("alert")).toContainText("Sin conexión.");
  await expect(page.locator(".notice")).toContainText("No podés guardar cambios hasta que vuelva.");
  await expect(sheet(page).getByRole("button", { name: "Guardar" })).toBeDisabled();
  await expect(sheet(page).getByRole("button", { name: "Quitar de la tripulación" })).toBeDisabled();
});

test("si la sesión venció, se avisa y no queda reclutado", async ({ page, account }) => {
  await compare(page, "Abnegado/a");
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*0/);
  await account.closeSession();
  await recruit(page, "Abnegado/a", "Ciencia");
  await expect(page.getByRole("alert").getByRole("button", { name: "Volver a entrar" })).toBeVisible();
  await expect(card(page, "Abnegado/a")).toContainText(/Ciencia\s*0/);
});

test("cada campaña tiene su tripulación y cambiar de campaña vacía las cartas", async ({ page, account }) => {
  await account.addMember({ abilityId: "h01", section: "recon" });
  await account.addCampaign("Los martes");
  await compare(page, "Abnegado/a");
  await expect(page.getByRole("banner")).toContainText("Los martes");
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(page.getByRole("heading", { name: "Todavía no cargaste tripulantes" })).toBeVisible();
  await page.getByRole("button", { name: /Los martes/ }).click();
  await page.getByRole("button", { name: "Campaña 1" }).click();
  await expect(page.getByRole("button", { name: /^Abnegado\/a/ })).toBeVisible();
  await page.getByRole("link", { name: "Salieron Reclutas" }).click();
  await expect(sheet(page).getByRole("button", { name: "Comparar" })).toBeDisabled();
});

test("exporta la tripulación y las prioridades", async ({ page, account }) => {
  await account.addMember({ abilityId: "h01", section: "recon", rank: 2 });
  await account.setPriority("h01", "useful");
  await open(page, "/ajustes");
  const [download] = await Promise.all([page.waitForEvent("download"), button(page, "Exportar mis datos").click()]);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain('"Abnegado/a";"Reconocimiento";"2"');
  expect(csv).toContain('"Abnegado/a";"Me sirve"');
});

test("al salir de la cuenta no queda nada en memoria", async ({ page, account }) => {
  await account.addMember({ abilityId: "h01", section: "recon" });
  await open(page, "/tripulacion");
  await expect(page.getByRole("button", { name: /^Abnegado\/a/ })).toBeVisible();
  await page.getByRole("link", { name: "Ajustes" }).click();
  await button(page, "Cerrar sesión").click();
  await expect(page).toHaveURL(/\/acceso$/);
  await account.reopenSession();
  await sleepApi(page);
  await page.evaluate(() => localStorage.setItem("vigilia:sesion", "yes"));
  await page.goBack();
  await expect(page.getByText("Abnegado/a")).toHaveCount(0);
});

for (const [width, size] of [
  [390, 16],
  [390, 32],
  [320, 16],
] as const) {
  test(`entra todo a ${width} px con letra de ${size}`, async ({ page, account }) => {
    await account.addMember({ abilityId: "h01", section: "recon" });
    await page.setViewportSize({ width, height: 844 });
    const measure = async () => {
      await page.evaluate((px) => document.documentElement.style.setProperty("font-size", `${px}px`), size);
      expect(
        await page.evaluate(() => ({
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          cut: [...document.querySelectorAll("nav a, .btn, .chip, .segmented button, .sections button")]
            .filter((element) => element.scrollWidth > element.clientWidth + 1)
            .map((element) => element.textContent),
          small: [...document.querySelectorAll("main a, main button, dialog button")]
            .filter((element) => element.getBoundingClientRect().height < 44 || element.getBoundingClientRect().width < 44)
            .map((element) => element.textContent),
        })),
      ).toEqual({ wide: 0, cut: [], small: [] });
    };
    await open(page, "/tripulacion");
    await expect(page.getByRole("button", { name: /^Abnegado\/a/ })).toBeVisible();
    await measure();
    await page.getByRole("button", { name: /^Abnegado\/a/ }).click();
    await measure();
    await open(page, "/tripulacion/habilidades");
    await expect(page.getByText("33 Habilidades")).toBeVisible();
    await measure();
    await compare(page, "Abnegado/a");
    await expect(card(page, "Abnegado/a")).toContainText(/Reconocimiento\s*1/);
    await measure();
    // El aviso queda entero por encima de la barra, también si esta ocupa dos renglones.
    await recruit(page, "Abnegado/a", "Ciencia");
    const [notice, bar] = await Promise.all([toast(page).boundingBox(), page.getByRole("navigation").boundingBox()]);
    expect((notice?.y ?? 0) + (notice?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
  });
}
