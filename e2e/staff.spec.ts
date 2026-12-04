import { expect, test } from "@playwright/test";

import { signIn } from "./helpers";

// One officer account is shared, so these run one at a time, on desktop only.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "Staff journeys run once, on desktop");

test("staff sign in is required, and wrong passwords are refused", async ({ page }) => {
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/staff\/sign-in$/);
  await page.getByLabel("Email address").fill("officer@council.example");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("error-summary")).toContainText(
    "Enter a correct email address and password",
  );
});

test("an officer checks people in, calls them and completes them", async ({ page }) => {
  await signIn(page);
  const expected = page.getByRole("table", { name: /not checked in/ });

  // Check in the first person who has not arrived yet.
  const row = expected.getByRole("row").nth(1);
  const reference = (await row.getByRole("cell").nth(1).textContent())!.trim();
  await row.getByRole("button", { name: /^Check in/ }).click();
  await expect(page.getByRole("status")).toContainText(`${reference} is checked in. Ticket number`);

  // Finish anyone already at this officer's counter, then call the next ticket.
  const complete = page.getByRole("button", { name: /^Complete ticket/ });
  if (await complete.isVisible()) await complete.click();
  await page.getByRole("button", { name: "Call next" }).click();
  await expect(page.getByRole("status")).toContainText(/Call ticket \d{3} to your counter/);
  await page.getByRole("button", { name: /^Complete ticket/ }).click();
  await expect(page.getByRole("status")).toContainText(/Ticket \d{3} is complete/);
});

test("checking in an unknown reference shows an error", async ({ page }) => {
  await signIn(page);
  await page.getByLabel("Appointment reference").fill("APT-999999");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.getByTestId("error-summary")).toContainText(
    "No appointment APT-999999 was found at this office.",
  );
});

test("officers cannot change times and places", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: "Times and places" })).toHaveCount(0);
  await page.goto("/staff/slots");
  await expect(page.getByText("Only office managers can change times and places.")).toBeVisible();
});

test("a manager changes the number of places and closes a time", async ({ page }) => {
  await signIn(page, "manager@council.example");
  await page.getByRole("link", { name: "Times and places" }).click();
  await page.getByLabel("Service").selectOption({ label: "Property tax enquiry" });
  await page.getByLabel("Date").fill("2027-03-03");
  await page.getByRole("button", { name: "Show times" }).click();

  await page.getByLabel("Places at 9:00am").fill("4");
  await page.getByLabel("Stop new bookings at 9:00am").check();
  await page.getByRole("button", { name: "Save 9:00am" }).click();
  await expect(page.getByRole("status")).toContainText(
    "9:00am now has 4 places and is closed to new bookings.",
  );

  await page.getByLabel("Places at 9:00am").fill("1");
  await page.getByLabel("Stop new bookings at 9:00am").uncheck();
  await page.getByRole("button", { name: "Save 9:00am" }).click();
  await expect(page.getByRole("status")).toContainText("9:00am now has 1 place.");
});
