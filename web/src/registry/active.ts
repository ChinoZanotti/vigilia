import { remembered } from "../session/remembered.ts";

// Campaña activa en este teléfono. Se guarda solo el id: el nombre lo da la API.
const store = remembered("vigilia:campana");
const listeners = new Set<() => void>();
let current = store.read();

export const getActiveId = () => current;

export function setActiveId(id: string | null): void {
  current = id;
  store.write(id);
  listeners.forEach((notify) => notify());
}

export function subscribeActiveId(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}
