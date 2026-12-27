/** Topes que comparten el front y la API. Aparte de api.ts, para que el front no cargue Zod. */
export const LIMITS = {
  campaigns: 10,
  campaignName: 40,
  /** Tripulantes por campaña. */
  crew: 100,
  /** Caracteres por nota. */
  notes: 5_000,
  /** Bytes de todas las notas de un usuario. */
  notesPerUser: 500_000,
} as const;
