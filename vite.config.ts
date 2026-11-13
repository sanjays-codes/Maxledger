import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  server: {
    host: "0.0.0.0"
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/services/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      reporter: ["text-summary", "lcov"],
      // Coverage targets. The build fails if a file drops below its target.
      // Money, saved-data and backup code is held to a high bar because a
      // bug there changes people's figures. Screens, Firebase and PDF
      // drawing need a device or a browser, so they have no target here.
      thresholds: {
        "src/services/money.ts": { lines: 95, functions: 95, statements: 95, branches: 85 },
        "src/services/ledgerFormat.ts": { lines: 90, functions: 90, statements: 90, branches: 75 },
        "src/services/totals.ts": { lines: 90, functions: 90, statements: 90, branches: 75 },
        "src/services/eventCategories.ts": { lines: 85, functions: 85, statements: 85, branches: 70 },
        "src/services/printScope.ts": { lines: 85, functions: 85, statements: 85, branches: 70 },
        "src/services/dataMerge.ts": { lines: 80, functions: 80, statements: 80, branches: 65 },
        "src/services/restore.ts": { lines: 80, functions: 80, statements: 80, branches: 65 }
      }
    }
  }
});
