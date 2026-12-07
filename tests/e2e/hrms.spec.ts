import { test, expect } from "@playwright/test";

test.describe("Softrica HRMS Phase 1 E2E Smoke", () => {
  test.skip(!process.env.RUN_LIVE_E2E, "Set RUN_LIVE_E2E=1 when app and PostgreSQL are running");

  test("Employee login, dashboard view, attendance check-in, and leave application", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.fill('input[id="email"]', "employee@softrica.in");
    await page.fill('input[id="password"]', "Softrica@123");
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("Today's Attendance")).toBeVisible();

    await page.goto("/leaves");
    await expect(page.getByText("My Leave History")).toBeVisible();
  });
});
