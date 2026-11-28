import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/electron/**/*.test.ts"],
    environment: "node",
    testTimeout: 15000,
  },
});
