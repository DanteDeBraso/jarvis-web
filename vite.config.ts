import { defineConfig } from "vitest/config";

// `npm run dev` forwards the Jarvis Cloud API to a local server, so the page and the API share an
// origin and the server needs no CORS settings during development.
const devServer = process.env.JARVIS_DEV_SERVER || "http://127.0.0.1:8080";

export default defineConfig({
  server: {
    proxy: {
      "/v1": { target: devServer, changeOrigin: true },
      "/healthz": { target: devServer, changeOrigin: true },
    },
  },
  preview: {
    proxy: {
      "/v1": { target: devServer, changeOrigin: true },
      "/healthz": { target: devServer, changeOrigin: true },
    },
  },
  build: {
    target: "es2022",
    sourcemap: true,
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
