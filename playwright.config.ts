import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3100);

// Freeze the app's clock on a Monday morning, so "today's queue" always has people in it.
// The database must be seeded with the same FIXED_NOW (see the CI workflow and README).
export const FIXED_NOW = process.env.FIXED_NOW ?? "2027-03-01T10:00:00+05:30";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    // Use an already installed Chromium instead of downloading one, when given.
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  // Tests run against a production build, the same thing users get.
  webServer: {
    command: `npm run start -- -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { FIXED_NOW },
  },
});
