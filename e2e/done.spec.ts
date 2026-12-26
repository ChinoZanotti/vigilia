import { expect, mark, open, row, test, toast } from "./fixtures.ts";

const SAVES = "**/api/campaigns/*/places/*/visited";
const PLACE = "/lugares/s03-3";
const NAME = "TOI-2 C «Pelúcido»";

test("se marca en el lugar, se ve en la lista y se puede deshacer", async ({ page, account }) => {
  await open(page);
  await row(page, "Pelúcido").getByRole("link").click();
  const done = page.getByRole("switch", { name: "Nada pendiente" });
  await expect(page.getByRole("button", { name: "Marcar como visitado" })).toBeEnabled();
  await expect(done).toHaveCount(0);
  await page.getByRole("button", { name: "Marcar como visitado" }).click();
  await expect(done).toHaveAttribute("aria-checked", "false");
  await done.click();
  await expect(done).toHaveAttribute("aria-checked", "true");
  await expect(toast(page)).toContainText(`Nada pendiente: ${NAME}`);
  await expect.poll(account.done).toEqual(["s03-3"]);

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(done).toHaveAttribute("aria-checked", "false");
  await expect(done).toBeFocused();
  await expect.poll(account.done).toEqual([]);
  expect(await account.visited()).toEqual(["s03-3"]);

  await page.keyboard.press("Space");
  await expect.poll(account.done).toEqual(["s03-3"]);
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(row(page, "Pelúcido")).toContainText("Nada pendiente");
  await expect(row(page, "Pelúcido").getByRole("link")).toHaveAccessibleName(/Nada pendiente/);
  // Sigue contando como visitado, y de los demás no se dice nada.
  await expect(page.getByText("1 de 3")).toBeVisible();
  await expect(page.getByRole("main").getByText(/pendiente/i)).toHaveCount(1);
  await page.getByRole("button", { name: "Visitados" }).click();
  await expect(row(page, "Pelúcido")).toHaveCount(1);
});

test("desmarcar visitado quita las dos marcas; Deshacer las devuelve y la nota queda", async ({ page, account }) => {
  await account.setDone("s03-3");
  await account.setNotes("s03-3", "Le tocó a Ana");
  await open(page);
  const check = mark(page, "Pelúcido");
  await expect(row(page, "Pelúcido")).toContainText("Nada pendiente");
  await check.click();
  await expect(toast(page)).toContainText(`Se quitaron «Visitado» y «Nada pendiente»: ${NAME}`);
  await expect(row(page, "Pelúcido")).not.toContainText("Nada pendiente");
  await expect.poll(account.visited).toEqual([]);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(check).toBeFocused();
  await expect(row(page, "Pelúcido")).toContainText("Nada pendiente");
  await expect.poll(account.done).toEqual(["s03-3"]);
  expect(await account.note("s03-3")).toBe("Le tocó a Ana");
});

test("volver a marcar visitado sin Deshacer no revive «nada pendiente», ni con toques seguidos", async ({ page, account }) => {
  await account.setVisited("s03-3");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(SAVES, async (route) => {
    await held;
    await route.continue();
  });
  await open(page, PLACE);
  await page.getByRole("switch").click();
  await page.getByRole("button", { name: "Visitado. Quitar marca" }).click();
  await page.getByRole("button", { name: "Marcar como visitado" }).click();
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  const second = page.waitForResponse((response) => response.request().postData() === '{"visited":true,"done":false}');
  release();
  await second;
  expect(await account.visited()).toEqual(["s03-3"]);
  expect(await account.done()).toEqual([]);
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
});

test("una nota que llega tarde no mezcla las marcas", async ({ page, account }) => {
  await account.setDone("s03-3");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  let stored = () => {};
  const saved = new Promise<void>((done) => (stored = done));
  await page.route("**/notes", async (route) => {
    const response = await route.fetch();
    stored();
    await held;
    await route.fulfill({ response });
  });
  await open(page, PLACE);
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await page.getByRole("textbox").fill("Seguimos el jueves");
  await page.getByRole("textbox").blur();
  await saved;
  await page.getByRole("switch").click();
  await expect.poll(account.done).toEqual([]);
  release();
  await expect(page.locator(".foot .saved")).toBeVisible();
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
});

test("si no se guarda, vuelve atrás y Reintentar lo guarda", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await page.route(SAVES, (route) => route.fulfill({ status: 500, json: { error: { code: "internal", message: "Algo salió mal.", requestId: "1" } } }));
  await open(page, PLACE);
  const done = page.getByRole("switch");
  await done.click();
  await expect(toast(page)).toContainText(`No se pudo guardar ${NAME}.`);
  await expect(done).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".notice")).toContainText("No se pudo guardar");
  await page.unroute(SAVES);
  await page.locator(".notice").getByRole("button", { name: "Reintentar" }).click();
  await expect(done).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".notice")).toHaveCount(0);
  expect(await account.done()).toEqual(["s03-3"]);
});

test("si no se sabe qué se guardó, se relee y se muestra la verdad", async ({ page, account }) => {
  await account.setVisited("s03-3");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  let sent = 0;
  await page.route(SAVES, async (route) => {
    if (++sent > 1) return route.fulfill({ status: 429, json: { error: { code: "rate_limited", message: "Hiciste muchos cambios.", requestId: "1" } } });
    await route.fetch();
    await held;
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"placeId":' });
  });
  await open(page, PLACE);
  const done = page.getByRole("switch");
  await done.click();
  await done.click();
  release();
  await expect(toast(page)).toContainText("Hiciste muchos cambios.");
  await expect(done).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".notice")).toContainText("No se pudo guardar");
  expect(await account.done()).toEqual(["s03-3"]);
});

test("un «nada pendiente» de resultado dudoso no revive al volver a marcar visitado", async ({ page, account }) => {
  await open(page, PLACE);
  await expect(page.getByRole("button", { name: "Marcar como visitado" })).toBeEnabled();
  await account.setDone("s03-3");
  await page.reload();
  await page.getByRole("button", { name: "Visitado. Quitar marca" }).click();
  await expect.poll(account.visited).toEqual([]);
  // Deshacer se guarda, pero la respuesta se corta y la relectura también falla.
  await page.route(SAVES, async (route) => {
    await route.fetch();
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"placeId":' });
  });
  await page.route("**/records", (route) => route.fulfill({ status: 429, json: { error: { code: "rate_limited", message: "Esperá.", requestId: "1" } } }));
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(toast(page)).toContainText("No se pudo guardar");
  await page.unroute(SAVES);
  await page.getByRole("button", { name: "Marcar como visitado" }).click();
  await expect.poll(account.done).toEqual([]);
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  expect(await account.visited()).toEqual(["s03-3"]);
});

test("con un guardado en viaje, cambiar de campaña no mezcla las marcas", async ({ page, account }) => {
  await account.setVisited("s03-3");
  const other = await account.addCampaign("Los martes");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(SAVES, async (route) => {
    await held;
    await route.continue();
  });
  await page.addInitScript((id) => localStorage.setItem("vigilia:campana", id), account.campaign.id);
  await open(page, PLACE);
  await page.getByRole("switch").click();
  await page.getByRole("link", { name: "Volver" }).click();
  await expect(row(page, "Pelúcido")).toContainText("Nada pendiente");
  await page.getByRole("button", { name: /Campaña 1/ }).click();
  await page.getByRole("button", { name: "Los martes" }).click();
  await expect(mark(page, "Pelúcido")).toHaveAttribute("aria-pressed", "false");
  await expect(row(page, "Pelúcido")).not.toContainText("Nada pendiente");
  release();
  await expect.poll(account.done).toEqual(["s03-3"]);
  expect(await account.visited(other.id)).toEqual([]);
  await expect(row(page, "Pelúcido")).not.toContainText("Nada pendiente");
});

test("sin conexión se ve, pero no se cambia", async ({ page, context, account }) => {
  await account.setDone("s03-3");
  await open(page, PLACE);
  await expect(page.getByRole("switch")).toBeEnabled();
  await context.setOffline(true);
  await expect(page.getByRole("switch")).toBeDisabled();
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "true");
});
