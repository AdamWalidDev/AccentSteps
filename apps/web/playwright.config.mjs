import { defineConfig } from "@playwright/test";

export default defineConfig({
    testDir: "./tests/browser",
    // The CoachFox snapshots contain only SVG artwork, with no platform fonts.
    expect: {
        toHaveScreenshot: {
            pathTemplate: "{testDir}/{testFilePath}-snapshots/{arg}{ext}",
            maxDiffPixelRatio: 0.01,
        },
    },
    webServer: {
        command: "npm run dev -- --host 127.0.0.1 --port 4173 --strictPort",
        url: "http://127.0.0.1:4173",
        reuseExistingServer: !process.env.CI,
    },
    use: {
        baseURL: "http://127.0.0.1:4173",
        browserName: "chromium",
        launchOptions: {
            ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
            args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
        },
    },
});
