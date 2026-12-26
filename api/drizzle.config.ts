import { defineConfig } from "drizzle-kit";

// Solo para generar migraciones a partir del esquema. No se conecta a ninguna base.
export default defineConfig({ dialect: "postgresql", schema: "./src/db/schema.ts", out: "./db/migrations" });
