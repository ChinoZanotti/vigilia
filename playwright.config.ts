import { defineConfig } from "@playwright/test";

const ci = Boolean(process.env.CI);

// Valores ficticios: estas pruebas no usan la base ni inician sesión.
const apiEnv = {
  PORT: "3100",
  PUBLIC_ORIGIN: "http://localhost:4173",
  DATABASE_URL: "postgres://nadie@localhost:1/nada",
  GOOGLE_CLIENT_ID: "prueba.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "prueba",
  COOKIE_KEY: Buffer.alloc(32).toString("base64"),
};

// Usa el Chrome instalado, para no descargar otro navegador.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    channel: "chrome",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    // En CI no: los informes son públicos y las trazas guardan cookies.
    trace: ci ? "off" : "retain-on-failure",
  },
  webServer: [
    { command: "npm start -w api", env: apiEnv, url: "http://localhost:3100/api/health" },
    {
      command: "npm run build && npm run preview -w web -- --port 4173 --strictPort",
      env: { API_ORIGIN: "http://localhost:3100" },
      url: "http://localhost:4173",
    },
  ],
});
