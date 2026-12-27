import { expect, sleepApi, test } from "./fixtures.ts";

const google = "Continuar con Google";

test("quien nunca entró llega a Acceso y puede seguir con Google", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL("/acceso");
  await expect(page.getByRole("heading", { level: 1, name: "Vigilia" })).toBeVisible();
  await expect(page.getByText("App no oficial. No afiliada a Awaken Realms")).toBeVisible();
  await expect(page.getByRole("link", { name: google })).toHaveAttribute("href", "/api/auth/google");
});

for (const [reason, text] of [
  ["cancelado", "Cancelaste el ingreso."],
  ["fallo", "No pudimos iniciar sesión. Probá de nuevo."],
  ["espera", "Hiciste muchos intentos. Esperá un minuto."],
]) {
  test(`explica un ingreso que terminó en «${reason}»`, async ({ page }) => {
    await page.goto(`/acceso?error=${reason}`);
    await expect(page.getByText(text ?? "")).toBeVisible();
    await expect(page.getByRole("link", { name: google })).toBeVisible();
  });
}

test("si no se puede comprobar la sesión, dice por qué y se puede reintentar", async ({ page, account }) => {
  const fail = (status: number, code: string, message: string) =>
    page.route("**/api/me", (route) => route.fulfill({ status, json: { error: { code, message, requestId: "1" } } }));
  await fail(429, "rate_limited", "Vigilia llegó al tope de uso de hoy.");
  await page.goto("/acceso");
  await expect(page.getByText("Marcá los lugares de ISS Vanguard que visitaste y guardá tus notas.")).toBeVisible();
  await expect(page.getByText("Vigilia llegó al tope de uso de hoy.")).toBeVisible();
  await expect(page.getByRole("link", { name: google })).toBeVisible();
  await page.unroute("**/api/me");
  await fail(400, "bad_request", "detalle");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText("No pudimos comprobar tu sesión.")).toBeVisible();
  await page.unroute("**/api/me");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("button", { name: `Campaña activa: ${account.campaign.name}` })).toBeVisible();
});

test("no muestra texto que venga en la dirección", async ({ page }) => {
  await page.goto("/acceso?error=toString");
  await expect(page.getByRole("link", { name: google })).toBeVisible();
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("espera a que el servidor despierte antes de ofrecer el ingreso", async ({ page }) => {
  await sleepApi(page);
  await page.goto("/acceso");
  await expect(page.getByRole("button", { name: "Conectando…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Despertando el servidor…" })).toBeDisabled();
  await page.unroute("**/api/**");
  await expect(page.getByRole("link", { name: google })).toBeVisible();
});

test("sin conexión no ofrece entrar", async ({ page, context }) => {
  await page.goto("/acceso");
  await context.setOffline(true);
  await expect(page.getByRole("button", { name: google })).toBeDisabled();
  await expect(page.getByText("Necesitás conexión para entrar.")).toBeVisible();
});

test("con la sesión abierta, Acceso lleva a Planetas", async ({ page, account }) => {
  await page.goto("/acceso");
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("button", { name: `Campaña activa: ${account.campaign.name}` })).toBeVisible();
});

test("volver de Google sin entrar no se presenta como sesión vencida", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("vigilia:sesion", "pending"));
  await page.goto("/");
  await expect(page).toHaveURL("/acceso");
});

test("si el servidor no despierta, lo explica en vez de mandar a una página caída", async ({ page }) => {
  await page.clock.install();
  await sleepApi(page);
  await page.goto("/acceso");
  await expect(page.getByRole("button", { name: "Conectando…" })).toBeVisible();
  const notice = page.getByText("El servidor no responde.");
  // Adelanta el reloj hasta agotar los reintentos.
  await expect(async () => {
    await page.clock.runFor(4_000);
    await expect(notice).toBeVisible({ timeout: 50 });
  }).toPass();
  await expect(page.getByRole("link", { name: google })).toHaveCount(0);
  await page.unroute("**/api/**");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("link", { name: google })).toBeVisible();
});

test("no ofrece entrar mientras averigua si ya hay sesión", async ({ page }) => {
  let answer = () => {};
  const asked = new Promise<void>((done) => (answer = done));
  await page.route("**/api/me", async (route) => {
    await asked;
    await route.continue();
  });
  const waiting = page.waitForRequest("**/api/me");
  await page.goto("/acceso");
  await waiting;
  await expect(page.getByRole("button", { name: "Conectando…" })).toBeDisabled();
  answer();
  await expect(page.getByRole("link", { name: google })).toBeVisible();
});

test("con el almacenamiento bloqueado se puede entrar igual", async ({ page, account }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = Storage.prototype.setItem = () => {
      throw new DOMException("Bloqueado", "SecurityError");
    };
  });
  await page.goto("/acceso");
  await expect(page.getByRole("button", { name: `Campaña activa: ${account.campaign.name}` })).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("si entra otra cuenta, no se ven los datos de la anterior", async ({ page, account }) => {
  await account.setVisited("s03-3");
  await page.addInitScript(() => localStorage.setItem("vigilia:sesion", "yes"));
  await page.goto("/");
  await expect(page.locator('[data-state="visited"]')).toHaveCount(1);
  // La sesión vence y Acceso lo comprueba, sin recargar la página.
  await account.closeSession();
  await page.evaluate(() => {
    history.pushState(null, "", "/acceso");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByRole("link", { name: google })).toBeVisible();
  // Vuelve a Planetas con la API sin contestar: no puede quedar nada en memoria.
  await sleepApi(page);
  await page.evaluate(() => {
    localStorage.setItem("vigilia:sesion", "yes");
    history.pushState(null, "", "/");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByRole("heading", { level: 1, name: "Planetas" })).toBeVisible();
  await expect(page.getByText("Cargando campaña…")).toBeVisible();
  await expect(page.locator('[data-state="visited"]')).toHaveCount(0);
});
