import { defineConfig } from "vitest/config";

// T-029/T-033: business rules must stay fully tested. CI fails if coverage drops.
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["src/index.ts"],
      thresholds: {
        "src/parcel-state.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/awb.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/payout.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/money.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        statements: 98,
        branches: 95,
        functions: 100,
        lines: 100,
      },
    },
  },
});
