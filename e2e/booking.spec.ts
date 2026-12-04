import { expect, test } from "@playwright/test";

import { bookAppointment, uniqueEmail } from "./helpers";

test("a citizen books, moves and cancels an appointment", async ({ page }) => {
  const { reference } = await bookAppointment(page);
  expect(reference).toMatch(/^APT-\d{6}$/);
  await expect(page.getByText("Booked", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Your identity card")).toBeVisible();

  await page.getByRole("link", { name: "Change the time" }).click();
  await expect(page.getByRole("heading", { name: "Choose a new time" })).toBeVisible();
  await expect(page.getByText("Your current time", { exact: true })).toBeVisible();
  // Pick a time on a later day.
  await page.getByRole("navigation", { name: "Choose a day" }).getByRole("link").nth(3).click();
  await page.locator('input[name="slot"]:not([disabled])').first().check();
  await page.getByRole("button", { name: "Move my appointment" }).click();
  await expect(page.getByRole("status")).toContainText("Your appointment has moved to");
  await expect(page.getByText("Moved to a new time")).toBeVisible();

  await page.getByRole("link", { name: "Cancel this appointment" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("status")).toContainText("Your appointment has been cancelled");
  await expect(page.getByRole("link", { name: "Change the time" })).toHaveCount(0);
});

test("another browser needs the reference and email to open an appointment", async ({
  page,
  browser,
}) => {
  const { reference, email } = await bookAppointment(page);

  const other = await (await browser.newContext()).newPage();
  await other.goto(`/appointments/${reference}`);
  await expect(other.getByRole("heading", { name: "Find your appointment" })).toBeVisible();
  await expect(other.getByLabel("Appointment reference")).toHaveValue(reference);

  await other.getByLabel("Email address").fill("someone.else@example.com");
  await other.getByRole("button", { name: "Find appointment" }).click();
  await expect(other.getByTestId("error-summary")).toContainText(
    "We could not find an appointment with that reference and email address",
  );

  await other.getByLabel("Email address").fill(email.toUpperCase());
  await other.getByRole("button", { name: "Find appointment" }).click();
  await expect(other.getByRole("heading", { name: `Appointment ${reference}` })).toBeVisible();
});

test("each step explains what is missing", async ({ page }) => {
  await page.goto("/book");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("error-summary")).toContainText("Select the service you need");
  await page.getByTestId("error-summary").getByRole("link").click();
  // The link moves focus to the first option, so keyboard users can answer straight away.
  await expect(page.getByLabel("Certified copy of a birth certificate")).toBeFocused();

  await page.getByLabel("Identity card: replacement").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("error-summary")).toContainText("Select an office");

  await page.getByLabel("Northgate Service Point").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("error-summary")).toContainText("Select a time");

  await page.locator('input[name="slot"]:not([disabled])').first().check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Email address").fill("not an email");
  await page.getByRole("button", { name: "Book appointment" }).click();
  const summary = page.getByTestId("error-summary");
  await expect(summary).toContainText("Enter your full name");
  await expect(summary).toContainText("Enter an email address in the correct format");
  await expect(page).toHaveTitle(/^Error: /);
});

test("the same email cannot book a service twice", async ({ page }) => {
  const email = uniqueEmail("twice");
  await bookAppointment(page, {
    email,
    service: "Property tax enquiry",
    office: "Harbour Road Office",
  });

  await page.goto("/book?service=property-tax-enquiry");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Harbour Road Office").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("navigation", { name: "Choose a day" }).getByRole("link").nth(5).click();
  await page.locator('input[name="slot"]:not([disabled])').last().check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Full name").fill("Twice");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Book appointment" }).click();
  await expect(page.getByTestId("error-summary")).toContainText(
    "This email address already has an appointment for this service",
  );
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the whole booking journey works", async ({ page }) => {
    const { reference } = await bookAppointment(page, {
      service: "Certified copy of a birth certificate",
    });
    expect(reference).toMatch(/^APT-\d{6}$/);

    await page.getByRole("link", { name: "Cancel this appointment" }).click();
    await page.getByRole("button", { name: "Yes, cancel it" }).click();
    await expect(page.getByRole("status")).toContainText("cancelled");
  });
});
