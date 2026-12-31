import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const button = (root, name) => root.getByRole("button", { name, exact: true });

async function start(page, guest = false) {
    await page.route("**/auth/me", route => route.fulfill(guest ? { status: 401 } : {
        json: { email: "tester@example.invalid", isAdmin: false, isBetaTester: true },
    }));
    await page.route("**/practice-activity", route => route.fulfill({ status: 204 }));
    await page.route("**/antiforgery-token", route => route.fulfill({ json: { token: "test" } }));
    await page.goto("/");
    if (guest) await button(page, "Browse lessons").click();
    await button(page, "Open menu").tap();
    return page.getByRole("dialog", { name: "Navigation" });
}

test("browser Back closes the menu first and menu selections replace it in history", async ({ page }) => {
    const menu = await start(page);
    const title = page.locator("h1");
    await page.goBack();
    await expect(menu).toBeHidden();
    await expect(button(page, "Open menu")).toBeFocused();
    await expect(title).toHaveText("Choose your lesson");
    await page.goForward();
    await expect(menu).toBeVisible();
    await button(menu, "The mountain hike").tap();
    await expect(title).toHaveText("The mountain hike");
    await button(page, "Open menu").tap();
    await page.goBack();
    await expect(menu).toBeHidden();
    await expect(title).toHaveText("The mountain hike");
    await button(page, "Open menu").tap();
    await button(menu, "Ordering coffee").tap();
    await expect(title).toHaveText("Ordering coffee");
    await page.goBack();
    await expect(title).toHaveText("The mountain hike");
    await expect(menu).toBeHidden();
    await page.goBack();
    await expect(title).toHaveText("Choose your lesson");
    await expect(menu).toBeHidden();
});

test("mobile navigation tracks the active lesson and keeps the selected filter", async ({ page }) => {
    const menu = await start(page);
    await expect(menu.locator(".coach-fox")).toBeVisible();
    await expect(menu.getByRole("navigation").getByRole("button")).toHaveText([
        "Lessons", "A rainy day", "The mountain hike", "The city at night",
        "Ordering coffee", "Making an appointment", "Giving a work update",
    ]);
    await expect(button(menu, "Lessons")).toHaveAttribute("aria-current", "page");
    await button(menu, "Close menu").tap();
    await button(page, "Advanced").tap();
    await button(page, "Open menu").tap();
    await button(menu, "The mountain hike").tap();
    await expect(page.getByRole("heading", { name: "The mountain hike" })).toBeVisible();
    await page.getByRole("button", { name: /Next passage/ }).click();
    await button(page, "Open menu").click();
    await expect(button(menu, "The city at night")).toHaveAttribute("aria-current", "page");
    await button(menu, "A rainy day").tap();
    await expect(page.getByRole("heading", { name: "A rainy day" })).toBeVisible();
    await button(page, "Open menu").click();
    await button(menu, "Lessons").tap();
    await expect(button(page, "Advanced")).toHaveAttribute("aria-pressed", "true");
});

test("dismissal restores focus, and desktop releases the modal and scroll lock", async ({ page }) => {
    const menu = await start(page);
    await expect(button(menu, "Close menu")).toBeFocused();
    await page.keyboard.press("Escape");
    const trigger = button(page, "Open menu");
    await expect(trigger).toBeFocused();
    await trigger.tap();
    await page.touchscreen.tap(10, 290);
    await expect(menu).toBeHidden();
    await trigger.tap();
    await page.setViewportSize({ width: 800, height: 600 });
    await expect(trigger).toHaveCount(0);
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");
    await expect(button(page, "Sign out")).toBeVisible();
});

test("guest navigation honours reduced motion and protects a live recording", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await context.grantPermissions(["microphone"]);
    const menu = await start(page, true);
    await expect(menu.locator(".menu-panel")).toHaveCSS("transition-duration", "0s");
    await expect(menu.locator(".coach-fox")).toHaveScreenshot("mobile-menu.png");
    await expect(button(menu, "Giving a work update")).toBeInViewport({ ratio: 1 });
    await expect(button(menu, "Sign in")).toBeInViewport({ ratio: 1 });
    await button(menu, "Making an appointment").tap();
    await expect(page.getByRole("heading", { name: "Making an appointment" })).toBeVisible();
    await button(page, "Open menu").tap();
    await expect(button(menu, "Making an appointment")).toHaveAttribute("aria-current", "page");
    expect(await menu.locator(".menu-panel").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await button(menu, "A rainy day").tap();
    await button(page, "Start recording").tap();
    await expect(button(page, "Stop recording")).toBeVisible();
    await expect(button(page, "Open menu")).toBeDisabled();
    await button(page, "Cancel take").tap();
    await button(page, "Open menu").tap();
    await button(menu, "Sign in").tap();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("stale history from a signed-out account cannot strand a guest in a passage", async ({ page }) => {
    await page.route("**/auth/logout", route => route.fulfill({ status: 204 }));
    const menu = await start(page);
    await button(menu, "The mountain hike").tap();
    await button(page, "Open menu").tap();
    await button(menu, "Sign out").tap();
    await button(page, "Browse lessons").tap();
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
    await page.goForward();
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
    await button(page, "Practise passage: Ordering coffee").tap();
    await expect(page.locator("h1")).toHaveText("Ordering coffee");
    await button(page, "Back to lessons").tap();
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
    await expect(page.locator(".guest-account")).toBeVisible();
});

test("mobile sign-out works once after history eviction", async ({ page }) => {
    let signOuts = 0;
    await page.route("**/auth/logout", route => {
        signOuts++;
        return route.fulfill({ status: 204 });
    });
    await page.route("**/recordings/usage", route => route.fulfill({ json: { remaining: 8 } }));
    const menu = await start(page);
    await button(menu, "A rainy day").tap();
    for (let i = 0; i < 53; i++) await page.locator(".next-passage").click();
    await button(page, "Open menu").tap();
    await button(menu, "Sign out").tap();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    expect(signOuts).toBe(1);
});

test("signing out from a passage returns to login", async ({ page }) => {
    await page.route("**/auth/logout", route => route.fulfill({ status: 204 }));
    const menu = await start(page);
    await button(menu, "The mountain hike").tap();
    await button(page, "Open menu").tap();
    await button(menu, "Sign out").tap();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});
