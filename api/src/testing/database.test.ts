import { expect, it } from "vitest";
import { createTestDatabase } from "../../../scripts/postgres.ts";

it.each(["postgres://u@db.example.com/postgres", "postgres://u@localhost/postgres?host=db.example.com"])(
  "no prepara bases de prueba fuera de esta máquina: %s",
  async (admin) => {
    await expect(createTestDatabase(admin, "vigilia_test")).rejects.toThrow("solo usan una base de esta máquina");
  },
);
