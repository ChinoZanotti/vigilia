import { z } from "zod";
import { PRIORITIES, SECTIONS, type Priority, type Section } from "./abilities.ts";
import { LIMITS } from "./limits.ts";
import { clean } from "./text.ts";

export { LIMITS };
export type { Priority, Section };

/** Reglas y formas que comparten el front y la API. */

const text = z.string().overwrite(clean);

/** Un nombre se tiene que poder volver a escribir: una sola línea y sin invisibles, salvo los que unen emojis. */
const INVISIBLE = /(?!(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F])\u200D(?=\p{Extended_Pictographic}))\p{Cf}/gu;
/** Hay rellenos que no son de formato pero tampoco se ven: con solo eso, el nombre quedaría en blanco. */
const VISIBLE = /[^\s\p{Default_Ignorable_Code_Point}\u2800]/u;
const oneLine = (value: string) => value.replace(INVISIBLE, "").replace(/\s+/g, " ");

export const campaignInput = z.strictObject({ name: text.overwrite(oneLine).trim().regex(VISIBLE).max(LIMITS.campaignName) });
/** `done` es «nada pendiente» y exige visitado. Sin `done`, se conserva lo que había. */
export const visitedInput = z
  .strictObject({ visited: z.boolean(), done: z.boolean().optional() })
  .refine(({ visited, done }) => visited || done !== true);
export const notesInput = z.strictObject({
  notes: text.max(LIMITS.notes),
  /** La versión sobre la que se escribió. 0 si el lugar no tenía nota. */
  notesVersion: z.int().min(0).max(2_147_483_647),
});

const section = z.enum(SECTIONS);
/** Escalafón. */
const rank = z.literal([1, 2, 3]);
export const crewInput = z.strictObject({
  /** Lo crea el front al abrir la hoja, para poder reintentar sin duplicar. */
  id: z.uuidv4(),
  abilityId: z.string(),
  section,
  rank,
});
/** Solo lo que cambió, para no pisar el resto. */
export const crewChange = z
  .strictObject({ section: section.optional(), rank: rank.optional() })
  .refine((change) => change.section !== undefined || change.rank !== undefined);
/** null la deja sin marcar. */
export const priorityInput = z.strictObject({ priority: z.enum(PRIORITIES).nullable() });

export type CampaignInput = z.infer<typeof campaignInput>;
export type VisitedInput = z.infer<typeof visitedInput>;
export type NotesInput = z.infer<typeof notesInput>;
export type CrewInput = z.infer<typeof crewInput>;
export type CrewChange = z.infer<typeof crewChange>;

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
  /** «Nada pendiente»: lo decide el jugador. */
  done: boolean;
  notes: string;
  notesVersion: number;
}

/** Respuesta al guardar: sin el texto, que el front ya tiene y gastaría la cuota de salida. */
export type SavedRecord = Omit<PlaceRecord, "notes">;

export interface CrewMember {
  id: string;
  abilityId: string;
  section: Section;
  /** Escalafón. */
  rank: 1 | 2 | 3;
}

/** De la cuenta: vale para todas sus campañas. */
export interface AbilityPriority {
  abilityId: string;
  priority: Priority;
}

/**
 * Todo lo de una cuenta, para descargarlo. Solo los lugares visitados o con nota.
 * Lo de tripulación es opcional porque el front se publica aparte y puede hablar con una API anterior.
 */
export interface AccountExport {
  campaigns: (Pick<Campaign, "name" | "createdAt"> & {
    records: Omit<PlaceRecord, "notesVersion">[];
    crew?: Omit<CrewMember, "id">[];
  })[];
  priorities?: AbilityPriority[];
}

/** Valores de `error` en /acceso cuando el login no termina bien. */
export type LoginError = "cancelado" | "espera" | "fallo";

export type ErrorCode =
  | "bad_request"
  | "campaign_limit"
  | "crew_limit"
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
