import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig } from "@playwright/test";

const fakeAI = `--import=${pathToFileURL(path.resolve("e2e/fake-ai.mjs")).href}`;
export default defineConfig({
  testDir: "e2e", fullyParallel: true, workers: 3, timeout: 30_000,
  use: { baseURL: "http://localhost:3111", actionTimeout: 5_000 },
  // Neither server gets a real key, so tests never spend money. Port 3111 has no AI. Port 3112 has a stand-in for it. Port 3113 has two.
  webServer: [{ command: "npm run start -- -p 3111", url: "http://localhost:3111", reuseExistingServer: false, env: { ADAPTION_API_KEY: "", GROQ_API_KEY: "" } },
  { command: "npm run start -- -p 3112", url: "http://localhost:3112", reuseExistingServer: false, env: { ADAPTION_API_KEY: "fake", GROQ_API_KEY: "", NODE_OPTIONS: fakeAI } },
  { command: "npm run start -- -p 3113", url: "http://localhost:3113", reuseExistingServer: false, env: { ADAPTION_API_KEY: "fake", GROQ_API_KEY: "fake", BRIEFREADY_SECOND_READER: "on", NODE_OPTIONS: fakeAI } }],
});
