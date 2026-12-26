import { expect, it } from "vitest";
import { readAuthEnv } from "./env.ts";

const valid = {
  PUBLIC_ORIGIN: "https://front.example",
  GOOGLE_CLIENT_ID: "x.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "privado",
  // Con + y /, como lo genera Render.
  COOKIE_KEY: Buffer.alloc(32, 0xfb).toString("base64"),
};

it("acepta la configuración del login y exige una clave de 32 bytes", () => {
  expect(readAuthEnv(valid).COOKIE_KEY).toHaveLength(32);
});

it.each([
  ["PUBLIC_ORIGIN", "https://front.example/"],
  ["GOOGLE_CLIENT_ID", "privado"],
  ["GOOGLE_CLIENT_SECRET", ""],
  ["COOKIE_KEY", "cHJpdmFkbw=="],
])("rechaza %s inválida sin mostrar su valor", (name, value) => {
  expect(() => readAuthEnv({ ...valid, [name]: value })).toThrow(new RegExp(`^Variables de entorno inválidas: ${name}$`));
});
