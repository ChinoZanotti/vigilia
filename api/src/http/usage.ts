import type { Request, RequestHandler, Response } from "express";
import { sql } from "drizzle-orm";
import type { Logger } from "pino";
import type { Db } from "../db/client.ts";
import { dailyUsage } from "../db/schema.ts";
import { errorCode, requestId, sendError } from "./errors.ts";

/**
 * Bytes por día. Render y Neon dan 5 GB de salida por mes cada uno: 100 MB diarios son 3,1 GB en el mes más largo.
 * Lo que queda es para los archivos del front y los pedidos sin sesión, que no pasan por acá.
 */
export const DAILY_BYTES = { total: 100_000_000, person: 10_000_000 };

/** Las cabeceras de una respuesta, redondeadas para arriba. */
const HEADERS = 1_000;
/** Lo que puede costar una lectura con todas las notas: 500 kB, el doble si todo son comillas, contado dos veces. Se aparta al empezar: varias a la vez no pueden pasar el tope. */
export const HEAVY = 2_300_000;
/** Lecturas de la lista de campañas por persona y por día que se permiten con el tope alcanzado. */
const SPARE_READS = 50;
/** Render no aclara si lo que pasa por el front se cuenta una vez o dos. */
const cost = (sent: number, received: number) => 2 * (sent + HEADERS) + received;

/** Suma al consumo de ese día y devuelve el total guardado. */
export type AddUsage = (day: string, bytes: number) => Promise<number>;

export const addUsage =
  (db: Db): AddUsage =>
  async (day, bytes) => {
    const [row] = await db
      .insert(dailyUsage)
      .values({ day, bytes })
      .onConflictDoUpdate({ target: dailyUsage.day, set: { bytes: sql`${dailyUsage.bytes} + excluded.bytes` } })
      .returning({ bytes: dailyUsage.bytes });
    if (!row) throw new Error("No se guardó el consumo");
    return row.bytes;
  };

interface Day {
  date: string;
  /** Total en la base. Se lee antes de aceptar el primer pedido: la API se duerme y pierde la memoria. */
  stored: number;
  ready: Promise<void>;
  /** Contado y todavía sin guardar. */
  pending: number;
  reserved: number;
  people: Map<string, number>;
  spareReads: Map<string, number>;
  reported: Set<string>;
}

interface UsageOptions {
  add: AddUsage;
  logger: Logger;
  limits?: Partial<typeof DAILY_BYTES>;
  now?: () => Date;
  /** Cuánto esperar para guardar varios pedidos juntos. */
  flushAfter?: number;
}

export type Usage = ReturnType<typeof createUsage>;

/** Tope diario de consumo: uno para todos, que sobrevive a los reinicios, y uno por persona, solo en memoria. */
export function createUsage({ add, logger, limits, now = () => new Date(), flushAfter = 5_000 }: UsageOptions) {
  const max = { ...DAILY_BYTES, ...limits };
  let current: Day | null = null;
  let timer: NodeJS.Timeout | null = null;
  /** Los días con algo por guardar: a medianoche puede haber dos. */
  const unsaved = new Set<Day>();

  async function today(): Promise<Day> {
    const date = now().toISOString().slice(0, 10);
    if (current?.date !== date) {
      const day: Day = { date, stored: 0, ready: Promise.resolve(), pending: 0, reserved: 0, people: new Map(), spareReads: new Map(), reported: new Set() };
      day.ready = add(date, 0).then((bytes) => {
        day.stored = bytes;
      });
      current = day;
      // Aunque no llegue ningún pedido, lo de cada persona no pasa de la medianoche: lo promete la página de Privacidad.
      const midnight = Date.parse(date) + 86_400_000;
      setTimeout(() => {
        day.people.clear();
        day.spareReads.clear();
        day.reported.clear();
      }, midnight - now().getTime()).unref();
    }
    const day = current;
    try {
      await day.ready;
    } catch (error) {
      // El próximo pedido vuelve a leerlo.
      if (current === day) current = null;
      throw error;
    }
    return day;
  }

  async function flush(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    for (const day of [...unsaved]) {
      unsaved.delete(day);
      const bytes = day.pending;
      // Mientras se guarda sigue contando como apartado.
      day.pending = 0;
      day.reserved += bytes;
      try {
        const total = await add(day.date, bytes);
        // Otro guardado pudo terminar antes con un total más nuevo.
        day.stored = Math.max(day.stored, total);
      } catch (error) {
        logger.warn({ event: "usage_not_saved", code: errorCode(error) });
        day.pending += bytes;
        // Se guarda con el próximo pedido: insistir solo no dejaría dormir a la base.
        unsaved.add(day);
      } finally {
        day.reserved -= bytes;
      }
    }
  }

  const charge = (day: Day, person: string, bytes: number) => day.people.set(person, (day.people.get(person) ?? 0) + bytes);

  function exceeded(day: Day, person: string): "daily_total" | "daily_person" | null {
    if (day.stored + day.pending + day.reserved >= max.total) return "daily_total";
    return (day.people.get(person) ?? 0) >= max.person ? "daily_person" : null;
  }

  function reject(res: Response, day: Day, person: string, limit: "daily_total" | "daily_person"): void {
    // Una vez por día: si no, quien insiste llenaría el registro.
    const key = limit === "daily_total" ? limit : person;
    if (!day.reported.has(key)) {
      day.reported.add(key);
      logger.warn({ event: "rate_limited", limit, requestId: requestId(res) });
    }
    const hours = 24 - now().getUTCHours();
    const wait = hours === 1 ? "en menos de una hora" : `en unas ${hours} horas`;
    const who = limit === "daily_total" ? "Vigilia llegó" : "Llegaste";
    sendError(res, 429, "rate_limited", `${who} al tope de uso de hoy. Probá de nuevo ${wait}.`);
  }

  return {
    flush,

    /** Va después de la sesión. `person` identifica a la persona aunque borre la cuenta y vuelva a entrar. */
    meter:
      (person: (res: Response) => string): RequestHandler =>
      async (req, res, next) => {
        // Express contestaría 304 con esta cabecera, sin decir cuánto se leyó de la base.
        delete req.headers["if-none-match"];
        const day = await today();
        const who = person(res);
        const limit = exceeded(day, who);
        if (limit && !allowedAnyway(req, day, who)) {
          reject(res, day, who, limit);
          return;
        }
        const reserved = /\/(records|export)\/?$/i.test(req.path) ? HEAVY : 0;
        day.reserved += reserved;
        charge(day, who, reserved);
        const received = req.body === undefined ? 0 : Buffer.byteLength(JSON.stringify(req.body));
        const settle = () => {
          const bytes = cost(Number(res.getHeader("content-length") ?? 0), received);
          day.reserved -= reserved;
          day.pending += bytes;
          charge(day, who, bytes - reserved);
          unsaved.add(day);
          timer ??= setTimeout(() => void flush(), flushAfter).unref();
        };
        // Se mide al terminar de responder y no por lo que llegó: si el cliente corta o pide solo las
        // cabeceras, la base ya mandó todo igual.
        let settled = false;
        const end = res.end.bind(res) as (...args: unknown[]) => Response;
        res.end = ((...args: unknown[]) => {
          if (!settled) settle();
          settled = true;
          return end(...args);
        }) as typeof res.end;
        next();
      },
  };
}

/** Borrar la cuenta no se frena nunca. El front lee antes la lista de campañas: se permite, pero no sin fin. */
function allowedAnyway(req: Request, day: Day, person: string): boolean {
  const path = req.path.toLowerCase().replace(/\/$/, "");
  if (req.method === "DELETE") return path === "/api/me";
  if (req.method !== "GET" || path !== "/api/campaigns") return false;
  const reads = (day.spareReads.get(person) ?? 0) + 1;
  day.spareReads.set(person, reads);
  return reads <= SPARE_READS;
}
