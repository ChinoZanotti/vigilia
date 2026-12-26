/**
 * Valor recordado en este teléfono, con respaldo en memoria por si el almacenamiento está bloqueado.
 * Nunca para tokens.
 */
export function remembered(key: string) {
  let memory: string | null = null;
  return {
    read(): string | null {
      try {
        return localStorage.getItem(key) ?? memory;
      } catch {
        return memory;
      }
    },
    write(value: string | null): void {
      memory = value;
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {
        // Queda en memoria, hasta cerrar la pestaña.
      }
    },
  };
}
