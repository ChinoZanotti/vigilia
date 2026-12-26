import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Igual que en Render: el navegador solo habla con el dominio del front.
const proxy = { "/api": process.env.API_ORIGIN ?? "http://localhost:3000" };

// La política que tendrá Render: la usa la vista previa para que las pruebas la vigilen.
const csp = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy, headers: { "Content-Security-Policy": csp } },
  // Nada incrustado como data:, para que la CSP pueda quedarse en 'self'.
  build: { assetsInlineLimit: 0 },
});
