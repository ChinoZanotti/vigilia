/**
 * Quita lo que no se ve y molesta: caracteres de control (Postgres rechaza el nulo y en JSON ocupan
 * seis veces más) y medios emojis, que se guardarían distintos de como se enviaron.
 */
export const clean = (value: string) => value.toWellFormed().replace(/[^\P{Cc}\n\r\t]/gu, "");
