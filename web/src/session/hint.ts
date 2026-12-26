import { remembered } from "./remembered.ts";

/**
 * Indicio de sesión en este teléfono, para abrir Planetas sin esperar a la API. No es un token ni da acceso.
 * "pending": salió hacia Google. "yes": la API ya reconoció la sesión.
 */
export type SessionHint = "pending" | "yes";

const KEY = "vigilia:sesion";
const store = remembered(KEY);

export function readHint(): SessionHint | null {
  const value = store.read();
  return value === "pending" || value === "yes" ? value : null;
}

export const writeHint = (value: SessionHint | null) => store.write(value);

/** Avisa cuando otra pestaña borra el indicio: se cerró la sesión o venció. */
export function onHintCleared(notify: () => void) {
  const listen = (event: StorageEvent) => {
    if (event.key === null || (event.key === KEY && event.newValue === null)) notify();
  };
  window.addEventListener("storage", listen);
  return () => window.removeEventListener("storage", listen);
}
