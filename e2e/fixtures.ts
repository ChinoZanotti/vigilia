import { randomInt, randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";
import { abilities } from "@vigilia/shared";
import type { AbilityPriority, Campaign, CrewMember, PlaceRecord, Priority } from "@vigilia/shared/api";
import { createSessions } from "../api/src/auth/sessions.ts";
import { connect } from "../api/src/db/client.ts";
import { createLogger } from "../api/src/log.ts";
import { DATABASE_URL } from "./database.ts";

const ORIGIN = "http://localhost:4173";

interface Account {
  campaign: Campaign;
  setVisited: (placeId: string, visited?: boolean) => Promise<void>;
  setDone: (placeId: string) => Promise<void>;
  /** Lugares con «nada pendiente» guardado. */
  done: () => Promise<string[]>;
  /** `version`: la guardada hasta ahora. */
  setNotes: (placeId: string, notes: string, version?: number) => Promise<void>;
  /** Texto guardado de verdad. */
  note: (placeId: string, campaignId?: string) => Promise<string | undefined>;
  addCampaign: (name: string) => Promise<Campaign>;
  removeCampaign: (id: string) => Promise<void>;
  /** Lo que quedó guardado de verdad. */
  visited: (campaignId?: string) => Promise<string[]>;
  /** En la primera campaña. Devuelve su id. */
  addMember: (member: Pick<CrewMember, "abilityId" | "section"> & Partial<CrewMember>) => Promise<string>;
  removeMember: (id: string) => Promise<void>;
  /** Tripulación guardada de verdad. */
  crew: () => Promise<CrewMember[]>;
  setPriority: (abilityId: string, priority: Priority) => Promise<void>;
  priorities: (campaignId?: string) => Promise<AbilityPriority[]>;
  /** Nombre de una Habilidad. */
  ability: (id: string) => string;
  /** Como si la sesión hubiera vencido. */
  closeSession: () => Promise<void>;
  /** En otra ventana entró otra persona: cambia la cookie y nada más. Devuelve su campaña. */
  switchAccount: () => Promise<string>;
  /** La misma cuenta vuelve a entrar. */
  reopenSession: () => Promise<void>;
}

/**
 * `account`: usuario nuevo con la sesión ya abierta. La sesión se crea en la base de pruebas con el código
 * de la API: no hay ninguna entrada alternativa al login.
 */
export const test = base.extend<{ account: Account }>({
  // Cada prueba es otro teléfono: juntas pasarían el límite de pedidos por cliente. Son 6 saltos, como en Render.
  // eslint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, use) => {
    const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
    await use({ "X-Forwarded-For": Array(6).fill(ip).join(", ") });
  },
  account: async ({ context, page }, use) => {
    const database = connect(DATABASE_URL, createLogger({ write: () => undefined }));
    const sessions = createSessions(database);
    const sub = `prueba-${randomUUID()}`;
    const enter = async (who = sub) => {
      const value = await sessions.open(who, null);
      await context.addCookies([
        { name: "__Host-session", value, domain: "localhost", path: "/", httpOnly: true, secure: true, sameSite: "Lax" },
      ]);
      return value;
    };
    const token = await enter();
    const { campaigns } = (await (await page.request.get("/api/campaigns")).json()) as { campaigns: Campaign[] };
    const [campaign] = campaigns;
    if (!campaign) throw new Error("Falta la primera campaña");
    const put = async (path: string, data: object) => {
      const response = await page.request.put(`/api/campaigns/${campaign.id}/places/${path}`, { data, headers: { Origin: ORIGIN } });
      expect(response.status()).toBe(200);
    };
    const crewPath = `/api/campaigns/${campaign.id}/crew`;
    const readRecords = async (id: string) =>
      ((await (await page.request.get(`/api/campaigns/${id}/records`)).json()) as { records: PlaceRecord[] }).records;
    await use({
      campaign,
      setVisited: (placeId, visited = true) => put(`${placeId}/visited`, { visited }),
      setDone: (placeId) => put(`${placeId}/visited`, { visited: true, done: true }),
      done: async () => (await readRecords(campaign.id)).filter((record) => record.done).map((record) => record.placeId),
      setNotes: (placeId, notes, notesVersion = 0) => put(`${placeId}/notes`, { notes, notesVersion }),
      note: async (placeId, id = campaign.id) => (await readRecords(id)).find((record) => record.placeId === placeId)?.notes,
      addCampaign: async (name) =>
        (await (await page.request.post("/api/campaigns", { data: { name }, headers: { Origin: ORIGIN } })).json()) as Campaign,
      removeCampaign: async (id) => {
        expect((await page.request.delete(`/api/campaigns/${id}`, { headers: { Origin: ORIGIN } })).status()).toBe(204);
      },
      visited: async (id = campaign.id) => (await readRecords(id)).filter((record) => record.visited).map((record) => record.placeId),
      addMember: async (member) => {
        const data = { id: randomUUID(), rank: 1, ...member };
        expect((await page.request.post(crewPath, { data, headers: { Origin: ORIGIN } })).status()).toBe(201);
        return data.id;
      },
      removeMember: async (id) => {
        expect((await page.request.delete(`${crewPath}/${id}`, { headers: { Origin: ORIGIN } })).status()).toBe(204);
      },
      crew: async () => ((await (await page.request.get(crewPath)).json()) as { crew: CrewMember[] }).crew,
      setPriority: async (abilityId, priority) => {
        expect((await page.request.put(`/api/campaigns/${campaign.id}/priorities/${abilityId}`, { data: { priority }, headers: { Origin: ORIGIN } })).status()).toBe(204);
      },
      priorities: async (id = campaign.id) =>
        ((await (await page.request.get(`/api/campaigns/${id}/priorities`)).json()) as { priorities: AbilityPriority[] }).priorities,
      ability: (id) => abilities.find((ability) => ability.id === id)?.name ?? id,
      closeSession: () => sessions.close(token),
      switchAccount: async () => {
        await enter(`prueba-${randomUUID()}`);
        const list = (await (await page.request.get("/api/campaigns")).json()) as { campaigns: Campaign[] };
        return list.campaigns[0]?.id ?? "";
      },
      reopenSession: async () => {
        await enter();
      },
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
