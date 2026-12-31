import { expect, test } from "@playwright/test";

const admin = { email: "admin@example.invalid", isAdmin: true, isBetaTester: false };
const counts = { windowDays: 30, attempts: 12, completed: 9, todayAttempts: 3, dailyLimit: 20, remaining: 17 };

test("admins see guest usage on demand even when beta analytics are unavailable", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.route("**/auth/me", route => route.fulfill({ json: admin }));
    await page.route("**/admin/practice-activity", route => route.fulfill({ status: 503 }));
    const calls = [];
    let data = counts;
    await page.route("**/admin/guest-trials", route => {
        calls.push(route.request().method());
        return route.fulfill({ json: data });
    });
    await page.goto("/");
    const open = page.getByRole("button", { name: "Practice analytics" });
    const panel = page.getByRole("region", { name: "Guest trials" });
    await expect(open).toBeVisible();
    expect(calls).toEqual([]);
    await open.click();
    await expect(page.getByRole("alert")).toContainText("Couldn’t load practice counts");
    await expect(panel).toContainText("Last 30 days (UTC)");
    await expect(panel).toContainText("12 checks accepted · 9 with feedback");
    await expect(panel).toContainText("Today’s guest allowance (UTC)");
    await expect(panel).toContainText("3 of 20 used · 17 remaining");
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(method => method === "GET")).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await page.getByRole("button", { name: "Close analytics" }).click();
    data = { ...counts, dailyLimit: 3, remaining: 0 };
    await open.click();
    await expect(panel).toContainText("3 of 3 used · 0 remaining");
});

test("inconsistent guest totals are never shown as an available allowance", async ({ page }) => {
    await page.route("**/auth/me", route => route.fulfill({ json: admin }));
    await page.route("**/admin/practice-activity", route => route.fulfill({ status: 503 }));
    await page.route("**/admin/guest-trials", route => route.fulfill({ json: { ...counts, remaining: 20 } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Practice analytics" }).click();
    const panel = page.getByRole("region", { name: "Guest trials" });
    await expect(panel).toContainText("Couldn’t load guest counts");
    await expect(panel).not.toContainText("remaining");
});
