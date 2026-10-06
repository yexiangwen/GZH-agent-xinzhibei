import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createCloudApiProxy } from "./scripts/cloud-api-proxy.mjs";

const apiTarget = process.env.MATERIAL_API_TARGET || "https://gzh.101-33-35-233.sslip.io";
const localApi = new URL(apiTarget).hostname === "127.0.0.1" || new URL(apiTarget).hostname === "localhost";
const cloud = localApi ? null : createCloudApiProxy(apiTarget);

export default defineConfig({
  define: { __MATERIAL_API_TARGET__: JSON.stringify(apiTarget) },
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
    proxy: { "/api": cloud?.proxy || { target: apiTarget, changeOrigin: true, secure: true }, "/reminders": { target: apiTarget, changeOrigin: true, secure: true } },
    watch: { ignored: ["**/.data/**", "**/.browser-profile/**", "**/artifacts/**"] },
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.data/**", "**/.browser-profile/**"] },
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [...(cloud ? [cloud.plugin] : []), react()],
});
