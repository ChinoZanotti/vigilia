/**
 * Indicio de sesión en este teléfono, para abrir Planetas sin esperar a la API. No es un token ni da acceso.
 * "pending": salió hacia Google. "yes": la API ya reconoció la sesión.
 */
export type SessionHint = "pending" | "yes";

const KEY = "vigilia:sesion";
/** Respaldo por si el almacenamiento está bloqueado: sin él, Acceso y Planetas se mandarían uno al otro sin fin. */
let memory: SessionHint | null = null;

export function readHint(): SessionHint | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "pending" || value === "yes" ? value : memory;
  } catch {
    return memory;
  }
}

export function writeHint(value: SessionHint | null): void {
  memory = value;
  try {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch {
    // Queda en memoria, hasta cerrar la pestaña.
  }
}
