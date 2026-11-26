import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import tailwind from "tailwindcss";
import autoprefixer from "autoprefixer";
import "dotenv/config";
const root = fileURLToPath(new URL(".", import.meta.url));
const srv = {
  host: "127.0.0.1",
  port: 5173,
  strictPort: true,
  allowedHosts: process.env.WEBAPP_URL ? [new URL(process.env.WEBAPP_URL).hostname] : [],
  proxy: { "/api": "http://127.0.0.1:3001" },
};
export default defineConfig({
  root,
  plugins: [react()],
  css: {
    postcss: {
      plugins: [
        tailwind({
          content: [`${root.replaceAll("\\", "/")}**/*.{html,tsx}`],
          theme: { extend: {} },
        }),
        autoprefixer(),
      ],
    },
  },
  server: srv,
  preview: srv,
});
