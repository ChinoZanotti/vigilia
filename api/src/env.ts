import { z } from "zod";

const schema = z.object({
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().refine(isSafeDatabaseUrl),
  PUBLIC_ORIGIN: z.string().refine((value) => URL.canParse(value) && new URL(value).origin === value),
  GOOGLE_CLIENT_ID: z.string().endsWith(".apps.googleusercontent.com"),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  COOKIE_KEY: z.string().transform((value, ctx) => {
    const key = Buffer.from(value, "base64");
    if (key.length === 32) return new Uint8Array(key);
    ctx.addIssue({ code: "custom" });
    return z.NEVER;
  }),
});

export type Env = z.infer<typeof schema>;

/** Fuera de esta máquina, la conexión tiene que verificar el certificado. */
function isSafeDatabaseUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol)) return false;
  // pg da prioridad a host y al último sslmode de la dirección.
  if (url.searchParams.has("host")) return false;
  const modes = url.searchParams.getAll("sslmode");
  return ["localhost", "127.0.0.1"].includes(url.hostname) || (modes.length === 1 && modes[0] === "verify-full");
}

export function readEnv(source: NodeJS.ProcessEnv): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    // Solo los nombres: los valores pueden ser secretos.
    const names = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Variables de entorno inválidas: ${names}`);
  }
  return result.data;
}
