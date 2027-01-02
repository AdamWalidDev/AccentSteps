import { expect, test } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });

test("Arabic daily practice keeps the English target and current word across a language switch", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const uploads = [];
    await page.route("**/auth/me", route => route.fulfill({ json: { email: "sam@example.invalid", isAdmin: false, isBetaTester: true } }));
    await page.route("**/practice-activity", route => route.fulfill({ status: 204 }));
    await page.route("**/antiforgery-token", route => route.fulfill({ json: { token: "test" } }));
    await page.route("**/recordings/usage", route => route.fulfill({ json: { remaining: 8 } }));
    await page.route(/\/(recordings|feedback)$/, route => {
        uploads.push(route.request().url());
        return route.abort();
    });
    await page.route("**/recommendations/daily?**", route => route.fulfill({ json: {
        practiceDate: "2027-01-02", targetLocale: "en-US", phoneme: "θ",
        explanation: "Time to review “three”. Try the same sound in “Thursday”.",
        words: [
            { wordId: "three", word: "three", kind: "review", passageId: 5, exampleWordIndex: 15, completed: false },
            { wordId: "thursday", word: "Thursday", kind: "new", passageId: 5, exampleWordIndex: 8, completed: false },
        ],
        passage: { id: 5, title: "Making an appointment", difficulty: "Intermediate" },
    } }));

    await page.goto("/?lang=ar");
    await expect(page.locator(".pip-reason")).toContainText("راجع نطق three");
    await expect(page.locator(".pip-reason")).toContainText("Thursday");
    await expect(page.locator(".pip-list b")).toHaveText(["three", "Thursday"]);
    await expect(page.locator(".pip-list b").first()).toHaveCSS("direction", "ltr");
    await expect(page.locator(".pip-home")).toHaveCSS("direction", "rtl");
    await expect(page.locator(".lesson-card h3")).toHaveText("يوم ممطر");
    await expect(page.locator(".lesson-preview")).toHaveCSS("direction", "ltr");
    await button(page, "متوسط").click();
    await expect(page.locator(".lesson-card h3")).toHaveText("رحلة جبلية");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await button(page, "ابدأ التدريب").click();
    await expect(page.locator(".pip-phrase")).toHaveText("around three thirty?");
    await expect(page.locator(".pip-phrase")).toHaveCSS("direction", "ltr");
    await expect(page.locator(".pip-cue")).toContainText("ضع طرف لسانك");
    await button(page, "الكلمة التالية").click();
    await expect(page.locator(".pip-target h2")).toHaveText("Thursday");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.locator(".language-toggle").click();
    await button(page, "English").click();
    await expect(page.getByText("Word 2 of 2")).toBeVisible();
    await expect(page.locator(".pip-target h2")).toHaveText("Thursday");
    await button(page, "Back to today’s practice").click();
    await expect(button(page, "Intermediate")).toHaveAttribute("aria-pressed", "true");
    expect(uploads).toEqual([]);
});

test("Arabic guest recap returns to the same English passage without sending a recording", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 780 });
    await page.context().grantPermissions(["microphone"]);
    await page.route("**/auth/me", route => route.fulfill({ status: 401 }));
    const uploads = [];
    await page.route(/\/(recordings|feedback|guest\/check)$/, route => {
        uploads.push(route.request().url());
        return route.abort();
    });

    await page.goto("/?lang=ar");
    await button(page, "تصفّح الدروس").click();
    await expect(page.locator(".lesson-card")).toHaveCount(6);
    await button(page, "تدرّب على نص «طلب القهوة»").click();
    await expect(page.locator(".practice-text")).toHaveCSS("direction", "ltr");
    await button(page, "ابدأ التسجيل").click();
    await expect(button(page, "أوقف التسجيل")).toBeVisible();
    await page.waitForTimeout(600);
    await button(page, "أوقف التسجيل").click();
    await expect(page.locator(".recording-review")).toBeVisible();
    await button(page, "العودة إلى الدروس").click();

    const recap = page.getByRole("region", { name: "ملخّص التدريب" });
    await expect(recap).toContainText("تدرّبت على قراءة نص «طلب القهوة».");
    await button(page, "إخفاء الملخّص").click();
    await button(page, "عرض الملخص").click();
    await button(page, "تدرّب على «طلب القهوة» مرة أخرى").click();
    await expect(page.locator(".lesson-banner h1")).toHaveText("طلب القهوة");
    await expect(page.locator(".recording-review")).toHaveCount(0);
    expect(uploads).toEqual([]);
});
