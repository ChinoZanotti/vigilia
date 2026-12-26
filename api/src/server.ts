import { createApp } from "./app.ts";
import { registerGoogleLogin } from "./auth/google.ts";
import { readAuthEnv, readEnv } from "./env.ts";
import { onProbeLogin, registerProbe } from "./probe.ts";

const { HOST, PORT, PROBE } = readEnv(process.env);
// Hasta la fase 6, el login solo existe con la prueba técnica activada.
const auth = PROBE ? readAuthEnv(process.env) : null;
const app = createApp((a) => {
  if (!auth) return;
  registerProbe(a);
  registerGoogleLogin(a, {
    origin: auth.PUBLIC_ORIGIN,
    clientId: auth.GOOGLE_CLIENT_ID,
    clientSecret: auth.GOOGLE_CLIENT_SECRET,
    cookieKey: auth.COOKIE_KEY,
    onLogin: onProbeLogin,
  });
});
const server = app.listen(PORT, HOST, (error) => {
  if (error) throw error;
  console.log(JSON.stringify({ level: "info", message: "API lista", port: PORT }));
});
server.requestTimeout = 30_000;

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
});
