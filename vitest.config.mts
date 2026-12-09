import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const alias = {
  "@": fileURLToPath(new URL("./src", import.meta.url)),
  "@tests": fileURLToPath(new URL("./tests", import.meta.url)),
  // `server-only` lève une erreur hors du bundler React Server : neutralisé pour les tests.
  "server-only": fileURLToPath(new URL("./tests/support/server-only-stub.ts", import.meta.url)),
};

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    globals: true,
    restoreMocks: true,
    env: { TZ: "UTC" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.generated.ts", "src/app/**", "src/**/*.d.ts"],
      reporter: ["text", "html", "lcov"],
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
        },
      },
      // Intégration TypeScript ↔ PostgreSQL : exécutés par `pnpm test:db` sur une base
      // éphémère (TEST_DATABASE_URL), jamais contre la base de développement.
      ...(process.env.TEST_DATABASE_URL
        ? [
            {
              extends: true as const,
              test: {
                name: "integration",
                environment: "node" as const,
                include: ["tests/integration/**/*.test.ts"],
                fileParallelism: false,
                env: {
                  TZ: "UTC",
                  DATABASE_URL: process.env.TEST_DATABASE_URL,
                  ORDER_TOKEN_SECRET: "integration-test-order-token-secret-0001",
                  SESSION_SECRET: "integration-test-session-secret-000000002",
                  DEMO_STAFF_PASSWORD: "integration-staff-pass",
                },
              },
            },
          ]
        : []),
      {
        extends: true,
        test: {
          name: "components",
          environment: "jsdom",
          include: ["tests/components/**/*.test.tsx"],
          setupFiles: ["./tests/support/setup-dom.ts"],
        },
      },
    ],
  },
});
