import type { DestinationStream } from "pino";
import { createApp, type AppOptions } from "../app.ts";
import type { Sessions } from "../auth/sessions.ts";
import { createCampaigns } from "../campaigns/service.ts";
import { createLogger } from "../log.ts";

export const ORIGIN = "https://front.example";
export const CLIENT_ID = "cliente.apps.googleusercontent.com";

const noSessions: Sessions = {
  open: () => Promise.reject(new Error("sin base")),
  find: () => Promise.resolve(null),
  close: () => Promise.resolve(),
  deleteAccount: () => Promise.resolve(),
};

/** API para pruebas. Junta los registros en `logs`; lo que no se indique queda ficticio. */
export function testApp(options: Partial<AppOptions> = {}) {
  const logs: string[] = [];
  const destination: DestinationStream = { write: (line) => void logs.push(line) };
  const app = createApp({
    origin: ORIGIN,
    logger: createLogger(destination),
    sessions: noSessions,
    campaigns: createCampaigns({
      db: null as never,
      transaction: () => Promise.reject(new Error("sin base")),
    }),
    google: {
      clientId: CLIENT_ID,
      clientSecret: "secreto-de-prueba",
      cookieKey: new Uint8Array(32).fill(7),
      fetch: () => Promise.reject(new Error("sin red")),
    },
    ...options,
  });
  return { app, logs };
}

/** Sesiones ficticias en las que cualquier cookie es del mismo usuario. */
export const signedIn: Sessions = { ...noSessions, find: () => Promise.resolve("usuario-1") };
export const SESSION = `__Host-session=${"a".repeat(43)}`;
