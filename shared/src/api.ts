import { z } from "zod";

/** Reglas y formas que comparten el front y la API. */
export const LIMITS = {
  campaigns: 10,
  campaignName: 40,
  /** Caracteres por nota. */
  notes: 5_000,
  /** Bytes de todas las notas de un usuario. */
  notesPerUser: 500_000,
} as const;

/**
 * Quita lo que no se ve y molesta: caracteres de control (Postgres rechaza el nulo y en JSON ocupan
 * seis veces más) y medios emojis, que se guardarían distintos de como se enviaron.
 */
const clean = (value: string) => value.toWellFormed().replace(/[^\P{Cc}\n\r\t]/gu, "");
const text = z.string().overwrite(clean);

export const campaignInput = z.strictObject({ name: text.trim().min(1).max(LIMITS.campaignName) });
export const visitedInput = z.strictObject({ visited: z.boolean() });
export const notesInput = z.strictObject({
  notes: text.max(LIMITS.notes),
  /** La versión sobre la que se escribió. 0 si el lugar no tenía nota. */
  notesVersion: z.int().min(0).max(2_147_483_647),
});

export type CampaignInput = z.infer<typeof campaignInput>;
export type VisitedInput = z.infer<typeof visitedInput>;
export type NotesInput = z.infer<typeof notesInput>;

export interface Campaign {
  id: string;
  name: string;
  /** Fecha en formato ISO. */
  createdAt: string;
}

/** Un lugar sin registro equivale a no visitado y sin nota. */
export interface PlaceRecord {
  placeId: string;
  visited: boolean;
  notes: string;
  notesVersion: number;
}

export type ErrorCode =
  | "bad_request"
  | "campaign_limit"
  | "forbidden"
  | "internal"
  | "last_campaign"
  | "login_failed"
  | "not_found"
  | "notes_conflict"
  | "notes_quota"
  | "rate_limited"
  | "unauthenticated"
  | "unsupported_media_type";

export interface ApiError {
  error: { code: ErrorCode; message: string; requestId: string };
  /** Solo en notes_conflict: lo que hay guardado. */
  current?: PlaceRecord;
}
