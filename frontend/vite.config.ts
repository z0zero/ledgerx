import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const backend = process.env.LEDGERX_API_URL ?? "http://localhost:8080";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 3000,
    strictPort: true,
    // Same origin as in production, where nginx forwards these paths. No CORS and no cross-site cookies are needed.
    proxy: Object.fromEntries(
      ["/api", "/actuator", "/swagger-ui", "/v3/api-docs"].map((path) => [path, { target: backend }]),
    ),
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Changes only when a dependency is updated, so returning visitors keep it in their cache.
          groups: [{ name: "framework", test: /node_modules\/(react|react-dom|react-router|scheduler)\// }],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
