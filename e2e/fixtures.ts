import { randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";
import type { Campaign, PlaceRecord } from "@vigilia/shared/api";
import { createSessions } from "../api/src/auth/sessions.ts";
import { connect } from "../api/src/db/client.ts";
import { createLogger } from "../api/src/log.ts";
import { DATABASE_URL } from "./database.ts";

const ORIGIN = "http://localhost:4173";

interface Account {
  campaign: Campaign;
  setVisited: (placeId: string, visited?: boolean) => Promise<void>;
  setNotes: (placeId: string, notes: string) => Promise<void>;
  addCampaign: (name: string) => Promise<Campaign>;
  removeCampaign: (id: string) => Promise<void>;
  /** Lo que quedó guardado de verdad. */
  visited: (campaignId?: string) => Promise<string[]>;
  /** Como si la sesión hubiera vencido. */
  closeSession: () => Promise<void>;
}

/**
 * `account`: usuario nuevo con la sesión ya abierta. La sesión se crea en la base de pruebas con el código
 * de la API: no hay ninguna entrada alternativa al login.
 */
export const test = base.extend<{ account: Account }>({
  account: async ({ context, page }, use) => {
    const database = connect(DATABASE_URL, createLogger({ write: () => undefined }));
    const sessions = createSessions(database);
    const token = await sessions.open(`prueba-${randomUUID()}`, null);
    await context.addCookies([
      { name: "__Host-session", value: token, domain: "localhost", path: "/", httpOnly: true, secure: true, sameSite: "Lax" },
    ]);
    const { campaigns } = (await (await page.request.get("/api/campaigns")).json()) as { campaigns: Campaign[] };
    const [campaign] = campaigns;
    if (!campaign) throw new Error("Falta la primera campaña");
    const put = async (path: string, data: object) => {
      const response = await page.request.put(`/api/campaigns/${campaign.id}/places/${path}`, { data, headers: { Origin: ORIGIN } });
      expect(response.status()).toBe(200);
    };
    await use({
      campaign,
      setVisited: (placeId, visited = true) => put(`${placeId}/visited`, { visited }),
      setNotes: (placeId, notes) => put(`${placeId}/notes`, { notes, notesVersion: 0 }),
      addCampaign: async (name) =>
        (await (await page.request.post("/api/campaigns", { data: { name }, headers: { Origin: ORIGIN } })).json()) as Campaign,
      removeCampaign: async (id) => {
        expect((await page.request.delete(`/api/campaigns/${id}`, { headers: { Origin: ORIGIN } })).status()).toBe(204);
      },
      visited: async (id = campaign.id) => {
        const { records } = (await (await page.request.get(`/api/campaigns/${id}/records`)).json()) as { records: PlaceRecord[] };
        return records.filter((record) => record.visited).map((record) => record.placeId);
      },
      closeSession: () => sessions.close(token),
    });
    await database.close();
  },
});

export { expect };

/** Entra como quien ya usó la app en este teléfono. */
export async function open(page: Page, path = "/") {
  await page.addInitScript(() => localStorage.setItem("vigilia:sesion", "yes"));
  await page.goto(path);
}
export const row = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });
export const mark = (page: Page, name: string) => row(page, name).locator(".check");
export const toast = (page: Page) => page.locator(".toast");

/** Render mientras la API despierta: contesta con una página suya. */
export const sleepApi = (page: Page) =>
  page.route("**/api/**", (route) => route.fulfill({ status: 503, contentType: "text/html", body: "<html></html>" }));
