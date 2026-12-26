import type { Page, Route } from "@playwright/test";
import { expect, mark, open, row, test, toast } from "./fixtures.ts";

const SAVES = "**/api/campaigns/*/places/*/visited";
const failure = (route: Route, status: number, code: string, message = "Algo salió mal.") =>
  route.fulfill({ status, json: { error: { code, message, requestId: "1" } } });
const count = (page: Page) => page.getByText(/^\d+ lugar(es)?$/);

test("marca al instante, lo guarda y se puede deshacer", async ({ page, account }) => {
  await open(page);
  const check = mark(page, "Pelúcido");
  await expect(check).toHaveAccessibleName("Visitado: TOI-2 C, «Pelúcido»");
  await check.click();
  await expect(check).toHaveAttribute("aria-pressed", "true");
  await expect(toast(page)).toContainText("Marcado como visitado: TOI-2 C «Pelúcido»");
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
  await expect(page.getByText("1 de 3")).toBeVisible();

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(check).toHaveAttribute("aria-pressed", "false");
  await expect(check).toBeFocused();
  await expect(toast(page)).toHaveCount(0);
  await expect.poll(() => account.visited()).toEqual([]);

  // El total de la campaña sale de otra lectura y tiene que acompañar.
  await check.click();
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
  await page.getByRole("link", { name: "Ajustes" }).click();
  await expect(page.getByText("1 de 72 visitados · activa")).toBeVisible();
});

test("el aviso se va solo, pero espera si se lo está usando", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await page.clock.install();
  await open(page);
  await mark(page, "Pelúcido").click();
  const undo = page.getByRole("button", { name: "Deshacer" });
  await undo.focus();
  await page.clock.runFor(10_000);
  await expect(undo).toBeVisible();
  await page.getByRole("searchbox").focus();
  await page.clock.runFor(5_000);
  await expect(undo).toBeVisible();
  await page.clock.runFor(2_000);
  await expect(undo).toHaveCount(0);
});

test("con varios toques seguidos queda el último", async ({ page, account }) => {
  const sent: unknown[] = [];
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(SAVES, async (route) => {
    sent.push(route.request().postDataJSON());
    if (sent.length === 1) await held;
    await route.continue();
  });
  await open(page);
  const check = mark(page, "Pelúcido");
  for (let i = 0; i < 4; i++) await check.click();
  await expect(check).toHaveAttribute("aria-pressed", "false");
  expect(sent).toEqual([{ visited: true }]);
  release();
  await expect.poll(() => sent).toEqual([{ visited: true }, { visited: false }]);
  await expect.poll(() => account.visited()).toEqual([]);
  await expect(check).toHaveAttribute("aria-pressed", "false");
});

test("si no se guarda, la marca vuelve atrás y se puede reintentar", async ({ page, account }) => {
  await page.route(SAVES, (route) => failure(route, 500, "internal"));
  await open(page);
  const check = mark(page, "Pelúcido");
  await check.click();
  await expect(toast(page)).toContainText("No se pudo guardar TOI-2 C «Pelúcido».");
  await expect(check).toHaveAttribute("aria-pressed", "false");
  await page.unroute(SAVES);
  await toast(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(check).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
});

test("explica el límite de cambios con el mensaje del servidor", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await page.route(SAVES, (route) => failure(route, 429, "rate_limited", "Hiciste muchos cambios."));
  await open(page);
  await mark(page, "Pelúcido").click();
  await expect(toast(page)).toContainText("Hiciste muchos cambios.");
});

test("si la sesión venció al marcar, se avisa y no queda marcado", async ({ page, account }) => {
  await open(page);
  const check = mark(page, "Pelúcido");
  await expect(check).toBeEnabled();
  await account.closeSession();
  await check.click();
  await expect(page.getByRole("alert").getByRole("button", { name: "Volver a entrar" })).toBeVisible();
  await expect(check).toHaveAttribute("aria-pressed", "false");
  await expect(check).toBeDisabled();
});

test("si guardar demora, se explica", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(SAVES, async (route) => {
    await held;
    await route.continue();
  });
  await open(page);
  await mark(page, "Pelúcido").click();
  await expect(page.getByText("Guardando. El servidor está despertando")).toBeVisible();
  release();
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("lo recién marcado sigue en Sin visitar hasta cambiar de filtro", async ({ page, account }) => {
  await open(page);
  await page.getByRole("button", { name: "Sin visitar" }).click();
  await mark(page, "Pelúcido").click();
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
  await expect(count(page)).toHaveText("72 lugares");
  await page.getByRole("button", { name: "Todos" }).click();
  await page.getByRole("button", { name: "Sin visitar" }).click();
  await expect(row(page, "Pelúcido")).toHaveCount(0);
});

test("se marca con el teclado, y el aviso no tapa la última fila", async ({ page, account }) => {
  await open(page);
  const last = page.locator(".check").last();
  await expect(last).toBeEnabled();
  await last.focus();
  await page.keyboard.press("Space");
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await account.visited()).length).toBe(1);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bottom = await last.evaluate((element) => element.closest("li")?.getBoundingClientRect().bottom ?? Infinity);
  expect(bottom).toBeLessThanOrEqual((await toast(page).boundingBox())?.y ?? 0);
});

test("sin conexión, los círculos se ven apagados y Deshacer no cambia nada", async ({ page, context, account }) => {
  await open(page);
  const check = mark(page, "Pelúcido");
  await check.click();
  await expect.poll(() => account.visited()).toEqual(["s03-3"]);
  await context.setOffline(true);
  await expect(check).toBeDisabled();
  await expect(check).toHaveCSS("opacity", "0.45");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(toast(page)).toContainText("Sin conexión. No se cambió TOI-2 C «Pelúcido».");
  await expect(check).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("si la sesión venció lejos del principio, el aviso de abajo da la salida", async ({ page, account }) => {
  await open(page);
  const last = page.locator(".check").last();
  await expect(last).toBeEnabled();
  await account.closeSession();
  await last.click();
  await expect(toast(page)).toContainText("Tu sesión venció.");
  await toast(page).getByRole("button", { name: "Volver a entrar" }).click();
  await expect(page).toHaveURL("/acceso");
});

test("el aviso no tapa la fila enfocada al avanzar con el teclado", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page);
  await expect(mark(page, "Pelúcido")).toBeEnabled();
  await mark(page, "Pelúcido").focus();
  await page.keyboard.press("Space");
  await expect(toast(page)).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const covered = await page.evaluate(() => {
      const box = document.activeElement?.getBoundingClientRect();
      const top = document.querySelector(".toast")?.getBoundingClientRect().top ?? Infinity;
      return (box?.bottom ?? 0) - top;
    });
    expect(covered).toBeLessThanOrEqual(0);
  }
});

test("un aviso sin botón también se va, aunque reemplace a uno con el foco", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await page.clock.install();
  await open(page);
  await mark(page, "Pelúcido").click();
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(SAVES, async (route) => {
    await held;
    await failure(route, 404, "not_found");
  });
  await mark(page, "Cuboide").click();
  await page.getByRole("button", { name: "Deshacer" }).focus();
  release();
  await expect(toast(page)).toContainText("No se guardó el cambio");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.clock.runFor(7_000);
  await expect(toast(page)).toHaveCount(0);
});

test("si fallan varias marcas, no se pierde ninguna de vista y se reintentan juntas", async ({ page, account }) => {
  await page.route(SAVES, (route) => failure(route, 500, "internal"));
  await open(page);
  await mark(page, "Pelúcido").click();
  await mark(page, "Cuboide").click();
  const notice = page.locator(".notice");
  await expect(notice).toContainText("No se pudieron guardar 2 lugares.");
  await page.unroute(SAVES);
  // Una marca que sí se guarda no tapa lo pendiente.
  await mark(page, "TOI-2 B").click();
  await expect(toast(page)).toContainText("Marcado como visitado: TOI-2 B");
  await expect(notice).toContainText("No se pudieron guardar 2 lugares.");
  await notice.getByRole("button", { name: "Reintentar" }).click();
  await expect(notice).toHaveCount(0);
  await expect.poll(async () => (await account.visited()).sort()).toEqual(["s03-1", "s03-2", "s03-3"]);
});

test("Reintentar sin conexión lo explica y no pierde lo pendiente", async ({ page, context, account }) => {
  expect(account.campaign.visited).toBe(0);
  await page.route(SAVES, (route) => failure(route, 500, "internal"));
  await open(page);
  await mark(page, "Pelúcido").click();
  await expect(toast(page)).toContainText("No se pudo guardar");
  await context.setOffline(true);
  await toast(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(toast(page)).toContainText("Sin conexión. Probá cuando vuelva.");
  await context.setOffline(false);
  await expect(page.locator(".notice")).toContainText("No se pudo guardar TOI-2 C «Pelúcido».");
});

test("si se guardó pero la respuesta no llegó, al releer se ve la verdad", async ({ page, account }) => {
  await page.route(SAVES, async (route) => {
    await route.fetch();
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"placeId":' });
  });
  await open(page);
  await mark(page, "Pelúcido").click();
  await expect(toast(page)).toContainText("No se pudo guardar");
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".notice")).toHaveCount(0);
  expect(await account.visited()).toEqual(["s03-3"]);
});

test("con la letra al doble, el aviso no tapa la última fila", async ({ page, account }) => {
  expect(account.campaign.visited).toBe(0);
  await open(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const last = page.locator(".check").last();
  await last.click();
  await expect(toast(page)).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bottom = await last.evaluate((element) => element.closest("li")?.getBoundingClientRect().bottom ?? Infinity);
  expect(bottom).toBeLessThanOrEqual((await toast(page).boundingBox())?.y ?? 0);
});

test("con la letra al doble y un nombre largo, el aviso no tapa la fila enfocada", async ({ page, account }) => {
  await account.setDone("s07-2");
  await open(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const check = page.locator("#visitado-s07-2");
  await expect(check).toHaveAttribute("aria-pressed", "true");
  await check.click();
  await expect(toast(page)).toContainText("Se quitaron «Visitado» y «Nada pendiente»");
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const shown = await page.evaluate(() => {
      const box = document.activeElement?.getBoundingClientRect();
      const top = document.querySelector(".toast")?.getBoundingClientRect().top ?? 0;
      return Math.min(box?.bottom ?? 0, top) - (box?.top ?? 0);
    });
    expect(shown).toBeGreaterThanOrEqual(44);
  }
});

test("Reintentar no reenvía lo que sí se había guardado", async ({ page, account }) => {
  const sent: string[] = [];
  await page.route(SAVES, async (route) => {
    sent.push(route.request().url());
    if (!route.request().url().includes("s03-3")) return failure(route, 429, "rate_limited");
    await route.fetch();
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"placeId":' });
  });
  await open(page);
  await mark(page, "Pelúcido").click();
  await expect(toast(page)).toContainText("No se pudo guardar");
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "true");
  // Otro dispositivo la quita, y después falla otro lugar.
  await account.setVisited("s03-3", false);
  await mark(page, "Cuboide").click();
  await expect(toast(page)).toContainText("No se pudo guardar TOI-2 «Cuboide».");
  await page.unroute(SAVES);
  await page.locator(".notice").getByRole("button", { name: "Reintentar" }).click();
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect.poll(account.visited).toEqual(["s03-1"]);
  expect(sent).toHaveLength(2);
});
