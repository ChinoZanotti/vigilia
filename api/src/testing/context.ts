// Direcciones de la base de pruebas que entrega scripts/test-setup.ts.
import "vitest";

declare module "vitest" {
  export interface ProvidedContext {
    adminUrl: string;
    apiUrl: string;
  }
}
