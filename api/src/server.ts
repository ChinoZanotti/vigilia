import { createApp } from "./app.ts";
import { readEnv } from "./env.ts";

const { HOST, PORT } = readEnv(process.env);
const server = createApp().listen(PORT, HOST, (error) => {
  if (error) throw error;
  console.log(JSON.stringify({ level: "info", message: "API lista", port: PORT }));
});
server.requestTimeout = 30_000;

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
});
