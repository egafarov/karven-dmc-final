import { defineConfig } from "vitest/config";

export default defineConfig({
  // F5.1: include .test.tsx (presentational component tests rendered via
  // react-dom/server — still environment "node", no jsdom needed; vitest
  // transpiles TSX with the automatic JSX runtime out of the box).
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
