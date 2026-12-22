import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react({ jsxRuntime: "classic" })],
  base: "/static/",
  server: {
    port: 5173,
    proxy: { "/api": process.env.VITE_API_TARGET || "http://127.0.0.1:8000" },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, "../sales_fastapi/static"),
    emptyOutDir: true,
  },
});
