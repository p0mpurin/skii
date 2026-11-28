import { defineConfig } from "@playwright/test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 45000,
  use: {
    baseURL: "http://localhost:3101",
    channel: process.env.PISTE_BROWSER || undefined,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 3101",
    url: "http://localhost:3101/api/school?view=public",
    timeout: 120000,
    env: {
      PISTE_DEMO: "true",
      SKIOFFICE_DEMO_SECRET: randomUUID() + randomUUID(),
      SKIOFFICE_STRIPE_TEST: "false",
      PISTE_NEXT_DIR: ".next-e2e",
      PISTE_DATA_FILE: join(tmpdir(), "piste-e2e-" + randomUUID() + ".json"),
      DATABASE_URL: "",
      POSTGRES_URL: "",
      BLOB_READ_WRITE_TOKEN: "",
    },
  },
});
