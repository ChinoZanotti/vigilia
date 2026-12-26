import { z } from "zod";

const schema = z.object({
  HOST: z.string().min(1).default("127.0.0.1"),
  PROBE: z.stringbool().default(false),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
});

const authSchema = z.object({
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
export type AuthEnv = z.infer<typeof authSchema>;

export const readEnv = (source: NodeJS.ProcessEnv): Env => parse(schema, source);
export const readAuthEnv = (source: NodeJS.ProcessEnv): AuthEnv => parse(authSchema, source);

function parse<T>(shape: z.ZodType<T>, source: NodeJS.ProcessEnv): T {
  const result = shape.safeParse(source);
  if (!result.success) {
    // Solo los nombres: los valores pueden ser secretos.
    const names = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Variables de entorno inválidas: ${names}`);
  }
  return result.data;
}
