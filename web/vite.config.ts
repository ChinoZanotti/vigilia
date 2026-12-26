import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { csp } from "./csp.ts";

// Igual que en Render: el navegador solo habla con el dominio del front.
const proxy = { "/api": process.env.API_ORIGIN ?? "http://localhost:3000" };

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  // La vista previa usa la política de Render para que las pruebas la vigilen.
  preview: { proxy, headers: { "Content-Security-Policy": csp } },
  // Nada incrustado como data:, para que la CSP pueda quedarse en 'self'.
  build: { assetsInlineLimit: 0 },
});
