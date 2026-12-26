import type { Request } from "express";

export const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

export function readCookie(req: Request, name: string): string | null {
  const prefix = `${name}=`;
  return (
    req
      .get("cookie")
      ?.split("; ")
      .find((cookie) => cookie.startsWith(prefix))
      ?.slice(prefix.length) ?? null
  );
}
