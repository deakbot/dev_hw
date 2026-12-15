import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// PocketBase läuft im Dev-Container auf 127.0.0.1:8090.
// Vite reicht API, Dateien und Admin-UI dorthin durch, damit Cookie und
// Anfragen same-origin bleiben – genau wie später in Produktion.
const PB = process.env.PB_URL || "http://127.0.0.1:8090";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  // Alle Quelldateien beim Start nach Abhängigkeiten durchsuchen. Sonst
  // entdeckt Vite neue Pakete erst im Browser, baut den Cache neu und liefert
  // bis dahin 504 "Outdated Optimize Dep" – die Seite bleibt weiß.
  optimizeDeps: {
    entries: ["index.html", "src/**/*.{ts,tsx}"],
  },
  server: {
    host: true,
    port: 5173,
    allowedHosts: true,
    // Unraid-Share im Container: Dateiänderungen nur per Polling zuverlässig
    watch: { usePolling: true, interval: 500 },
    proxy: {
      "/api": { target: PB, changeOrigin: false },
      // Admin-UI von PocketBase (/_/), nicht Vites eigene /@…-Pfade
      "^/_(/|$)": { target: PB, changeOrigin: false },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
