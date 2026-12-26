import { expect, it } from "vitest";
import { readEnv } from "./env.ts";

const valid = {
  DATABASE_URL: "postgres://api:privado@algo-pooler.neon.tech/vigilia?sslmode=verify-full",
  PUBLIC_ORIGIN: "https://front.example",
  GOOGLE_CLIENT_ID: "x.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "privado",
  // Con + y /, como lo genera Render.
  COOKIE_KEY: Buffer.alloc(32, 0xfb).toString("base64"),
};

it("acepta una configuración completa y pone los valores por defecto", () => {
  const env = readEnv(valid);
  expect(env).toMatchObject({ HOST: "127.0.0.1", PORT: 3000 });
  expect(env.COOKIE_KEY).toHaveLength(32);
});

it.each([
  ["PORT", "privado"],
  ["DATABASE_URL", "privado"],
  ["DATABASE_URL", "postgres://api:privado@algo.neon.tech/vigilia"],
  ["DATABASE_URL", "postgres://api:privado@algo.neon.tech/vigilia?sslmode=require"],
  ["DATABASE_URL", "postgres://api:privado@algo.neon.tech/vigilia?sslmode=verify-full&sslmode=disable"],
  ["DATABASE_URL", "postgres://api:privado@localhost/vigilia?host=remoto"],
  ["PUBLIC_ORIGIN", "https://front.example/"],
  ["GOOGLE_CLIENT_ID", "privado"],
  ["GOOGLE_CLIENT_SECRET", ""],
  ["COOKIE_KEY", "cHJpdmFkbw=="],
])("rechaza %s inválida sin mostrar su valor (%#)", (name, value) => {
  expect(() => readEnv({ ...valid, [name]: value })).toThrow(new RegExp(`^Variables de entorno inválidas: ${name}$`));
});

it("no arranca si falta alguna", () => {
  expect(() => readEnv({})).toThrow(/DATABASE_URL, PUBLIC_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, COOKIE_KEY$/);
});
