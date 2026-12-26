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

/** Un nombre se tiene que poder volver a escribir: una sola línea y sin invisibles, salvo los que unen emojis. */
const INVISIBLE = /(?!(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F])\u200D(?=\p{Extended_Pictographic}))\p{Cf}/gu;
/** Hay rellenos que no son de formato pero tampoco se ven: con solo eso, el nombre quedaría en blanco. */
const VISIBLE = /[^\s\p{Default_Ignorable_Code_Point}\u2800]/u;
const oneLine = (value: string) => value.replace(INVISIBLE, "").replace(/\s+/g, " ");

export const campaignInput = z.strictObject({ name: text.overwrite(oneLine).trim().regex(VISIBLE).max(LIMITS.campaignName) });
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
  /** Cantidad de lugares visitados. */
  visited: number;
}

/** Un lugar sin registro equivale a no visitado y sin nota. */
export interface PlaceRecord {
  placeId: string;
  visited: boolean;
  notes: string;
  notesVersion: number;
}

/** Respuesta al guardar: sin el texto, que el front ya tiene y gastaría la cuota de salida. */
export type SavedRecord = Omit<PlaceRecord, "notes">;

/** Valores de `error` en /acceso cuando el login no termina bien. */
export type LoginError = "cancelado" | "espera" | "fallo";

export type ErrorCode =
  | "bad_request"
  | "campaign_limit"
  | "forbidden"
  | "internal"
  | "last_campaign"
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
