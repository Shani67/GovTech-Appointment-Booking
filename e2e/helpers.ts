import { expect, type Page } from "@playwright/test";

let counter = 0;
export const uniqueEmail = (name = "citizen") =>
  `${name}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.${counter++}@example.com`;

/** Books through the whole journey and returns the reference and email used. */
export async function bookAppointment(
  page: Page,
  {
    service = "Passport: photo and fingerprints",
    office = "Lakeside Civic Centre",
    email = uniqueEmail(),
    name = "Sanduni Perera",
  } = {},
) {
  await page.goto("/");
  await page.getByRole("link", { name: "Start now" }).click();
  await page.getByLabel(service).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(office).check();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Choose a time");
  await page.locator('input[name="slot"]:not([disabled])').first().check();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Check your appointment");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Book appointment" }).click();

  await expect(page.getByRole("heading", { name: "Appointment booked" })).toBeVisible();
  const reference = (await page.getByTestId("reference").textContent())!.trim();
  return { reference, email, name };
}

export async function signIn(page: Page, email = "officer@council.example") {
  await page.goto("/staff/sign-in");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill("demo-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today's queue", level: 1 })).toBeVisible();
}
