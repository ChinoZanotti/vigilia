import { createApp } from "./app.ts";
import { createSessions } from "./auth/sessions.ts";
import { createCampaigns } from "./campaigns/service.ts";
import { createCrew } from "./crew/service.ts";
import { connect } from "./db/client.ts";
import { readEnv } from "./env.ts";
import { addUsage, createUsage } from "./http/usage.ts";
import { createLogger } from "./log.ts";

const env = readEnv(process.env);
const logger = createLogger();
const database = connect(env.DATABASE_URL, logger);
const usage = createUsage({ add: addUsage(database.db), logger });

const server = createApp({
  origin: env.PUBLIC_ORIGIN,
  logger,
  sessions: createSessions(database),
  campaigns: createCampaigns(database),
  crew: createCrew(database),
  usage,
  google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, cookieKey: env.COOKIE_KEY },
}).listen(env.PORT, env.HOST, (error) => {
  if (error) throw error;
  logger.info({ event: "ready", port: env.PORT });
});
server.requestTimeout = 30_000;

process.on("SIGTERM", () => {
  // Ya, por si una conexión abierta demora el cierre más de lo que se espera.
  void usage.flush();
  server.close(() => {
    void usage
      .flush()
      .then(() => database.close())
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
});
