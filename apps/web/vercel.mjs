// Keep the web bundle and sample media static. Only API routes wake Render.
// A frontend-only preview has no backend by default.
const origin = process.env.RENDER_API_ORIGIN?.replace(/\/$/, "")
if (origin && !/^https:\/\/[a-z0-9-]+\.onrender\.com$/i.test(origin)) {
    throw new Error("RENDER_API_ORIGIN must be the HTTPS origin of the Render web service.")
}

const paths = [
    "/auth/:path*", "/admin/:path*", "/guest/:path*", "/antiforgery-token",
    "/recordings/:path*", "/recommendations/:path*", "/practice-activity", "/feedback",
]

export const config = {
    rewrites: [
        { source: "/try", destination: "/index.html" },
        { source: "/try/", destination: "/index.html" },
        ...(origin ? paths.map(source => ({ source, destination: origin + source })) : []),
    ],
}
