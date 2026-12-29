import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e", fullyParallel: true, workers: 3, timeout: 30_000,
  use: { baseURL: "http://localhost:3111" },
  // No key is passed, so these tests cover rules-only mode and never spend money.
  webServer: { command: "npm run start -- -p 3111", url: "http://localhost:3111", reuseExistingServer: false, env: { ADAPTION_API_KEY: "", GROQ_API_KEY: "" } },
});
