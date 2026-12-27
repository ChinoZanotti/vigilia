import type { Page } from "@playwright/test";
import { expect, mark, open, row, sleepApi, test } from "./fixtures.ts";

const count = (page: Page) => page.getByText(/^\d+ lugar(es)?$/);

test("busca un lugar y limpia la búsqueda", async ({ page, account }) => {
  expect(account.campaign.name).toBe("Campaña 1");
  await open(page);
  await expect(count(page)).toHaveText("72 lugares");
  const search = page.getByRole("searchbox", { name: "Buscar por lugar o sistema" });
  await search.fill("k3 569");
  await expect(count(page)).toHaveText("4 lugares");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["K3-569"]);

  await search.fill("zzz");
  await expect(page.getByRole("heading", { name: "No hay lugares que coincidan" })).toBeVisible();
  await page.getByRole("button", { name: "Limpiar búsqueda" }).first().click();
  await expect(count(page)).toHaveText("72 lugares");
  await expect(search).toBeFocused();
});

test("limpiar la búsqueda sin resultados conserva los filtros", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await open(page);
  await page.getByRole("button", { name: "Visitados" }).click();
  await page.getByRole("searchbox").fill("zzz");
  await page.locator(".empty").getByRole("button", { name: "Limpiar búsqueda" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(count(page)).toHaveText("1 lugar");
  await expect(page.getByRole("button", { name: "Visitados" })).toHaveAttribute("aria-pressed", "true");
});

test("la barra marca Planetas también dentro de un lugar", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page, "/lugares/s03-3");
  const nav = page.getByRole("navigation", { name: "Principal" });
  await expect(nav.getByRole("link", { name: "Planetas" })).toHaveAttribute("aria-current", "true");
  await nav.getByRole("link", { name: "Sistemas" }).click();
  await expect(nav.getByRole("link", { name: "Sistemas" })).toHaveAttribute("aria-current", "page");
  await expect(nav.locator("[aria-current]")).toHaveCount(1);
});

test("si la carga falla, la campaña no queda cargando", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await page.route("**/api/campaigns", (route) => route.fulfill({ status: 429, json: { error: { code: "rate_limited", message: "Esperá.", requestId: "1" } } }));
  await open(page);
  await expect(page.getByRole("button", { name: "Campaña sin cargar" })).toBeDisabled();
  await page.goto("/lugares/s03-3");
  await expect(page.getByText("Campaña sin cargar")).toBeVisible();
});

test("una falla inesperada se explica en español y deja recargar", async ({ page, account }) => {
  // Una respuesta que la app no sabe leer.
  await page.route(`**/api/campaigns/${account.campaign.id}/records`, (route) => route.fulfill({ json: { records: [null] } }));
  await open(page);
  await expect(page.getByRole("alert")).toContainText("Algo salió mal");
  await page.unroute(`**/api/campaigns/${account.campaign.id}/records`);
  await page.getByRole("button", { name: "Recargar" }).click();
  await expect(count(page)).toHaveText("72 lugares");
});

test("muestra lo visitado y lo anotado, y filtra", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await account.setNotes("s03-1", "Volver con más energía");
  await open(page);
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
  await expect(mark(page, "Cuboide")).toHaveAttribute("aria-pressed", "false");
  await expect(row(page, "Cuboide").getByText("Con nota")).toBeVisible();

  await page.getByRole("button", { name: "Visitados" }).click();
  await expect(count(page)).toHaveText("1 lugar");
  await page.getByRole("button", { name: "Sin visitar" }).click();
  await expect(count(page)).toHaveText("71 lugares");
  await page.getByRole("button", { name: "Aterrizaje" }).click();
  await expect(count(page)).toHaveText("17 lugares");
});

test("sin visitados, el filtro ofrece una salida", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page);
  await page.getByRole("button", { name: "Visitados" }).click();
  await expect(page.getByRole("heading", { name: "Todavía no marcaste ningún lugar" })).toBeVisible();
  await page.getByRole("button", { name: "Ver todos" }).click();
  await expect(count(page)).toHaveText("72 lugares");
});

test("desde Sistemas se llega al grupo, con el foco en su nombre y sin filtros", async ({ page, account }) => {
  await account.setVisited("s20-1");
  await open(page);
  await page.getByRole("searchbox").fill("toi");
  await page.getByRole("link", { name: "Sistemas" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sistemas" })).toBeFocused();
  await expect(page.getByRole("progressbar", { name: "Visitados en la campaña" })).toHaveAttribute("aria-valuetext", "1 de 72");
  await expect(page.getByRole("progressbar", { name: "Visitados en K3-569" })).toHaveAttribute("aria-valuetext", "1 de 4");

  await page.getByRole("link", { name: "K3-569" }).click();
  const heading = page.getByRole("heading", { level: 2, name: "K3-569" });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  // Que no quede debajo del encabezado fijo.
  const top = (await heading.boundingBox())?.y ?? 0;
  expect(top).toBeGreaterThan((await page.locator("header").boundingBox())?.height ?? Infinity);
  await expect(count(page)).toHaveText("72 lugares");
});

test("sin texto en la búsqueda, la salida es quitar los filtros", async ({ page, account }) => {
  await account.setVisited("s03-1");
  await open(page);
  await page.getByRole("button", { name: "Visitados" }).click();
  await page.getByRole("button", { name: "Aterrizaje" }).click();
  await page.getByRole("button", { name: "Quitar filtros" }).click();
  await expect(count(page)).toHaveText("72 lugares");
});

test("al volver atrás se conservan la búsqueda y la posición", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page);
  await page.getByRole("button", { name: "Aterrizaje" }).click();
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.getByRole("link", { name: "Sistemas" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sistemas" })).toBeFocused();
  await page.goBack();
  await expect(count(page)).toHaveText("18 lugares");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
});

test("con el servidor dormido se ve el catálogo, sin afirmar qué falta visitar", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await sleepApi(page);
  await open(page);
  await expect(count(page)).toHaveText("72 lugares");
  await expect(page.locator("[aria-pressed].check")).toHaveCount(0);
  await expect(page.locator(".check:enabled")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sin visitar" })).toBeDisabled();
  await expect(page.getByText("Despertando el servidor, puede tardar un minuto.")).toBeVisible();

  await page.unroute("**/api/**");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true", { timeout: 2_000 });
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("una sesión vencida se avisa y permite volver a entrar", async ({ page, account }) => {
  await account.closeSession();
  await open(page);
  await expect(page.getByRole("alert")).toContainText("Tu sesión venció");
  await expect(count(page)).toHaveText("72 lugares");
  await page.getByRole("button", { name: "Volver a entrar" }).click();
  await expect(page).toHaveURL("/acceso");
  await expect(page.getByRole("link", { name: "Continuar con Google" })).toBeVisible();
});

test("sin conexión se avisa y se sigue viendo lo cargado", async ({ page, context, account }) => {
  await account.setVisited("s03-3");
  await open(page);
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
  await context.setOffline(true);
  await expect(page.locator(".check:enabled")).toHaveCount(0);
  await expect(page.getByText("Sin conexión. No podés marcar hasta que vuelva.")).toBeVisible();
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
});

test("un límite de pedidos no se reintenta y se explica", async ({ page, account }) => {
  let calls = 0;
  await page.route(`**/api/campaigns/${account.campaign.id}/records`, (route) => {
    calls++;
    const error = { code: "rate_limited", message: "Hiciste muchos pedidos seguidos. Probá de nuevo más tarde.", requestId: "1" };
    return route.fulfill({ status: 429, json: { error } });
  });
  await open(page);
  await expect(page.getByText("Hiciste muchos pedidos seguidos.")).toBeVisible();
  expect(calls).toBe(1);
});

test("Reintentar conserva el aviso y el foco, y al resolverse el foco va al título", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  let failing = true;
  await page.route("**/api/campaigns", async (route) => {
    if (failing) return route.fulfill({ status: 500, json: { error: { code: "internal", message: "", requestId: "1" } } });
    await held;
    return route.continue();
  });
  await open(page);
  await expect(page.getByText("No pudimos cargar tu registro.")).toBeVisible();
  failing = false;
  const retry = page.getByRole("button", { name: "Reintentar" });
  const asked = page.waitForRequest("**/api/campaigns");
  await retry.click();
  await asked;
  await expect(page.getByText("Despertando el servidor")).toBeVisible({ timeout: 1_000 });
  await expect(retry).toBeFocused();
  answer();
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("la salida de una lista vacía no pierde el foco", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page);
  await page.getByRole("button", { name: "Visitados" }).click();
  await page.getByRole("button", { name: "Ver todos" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});
