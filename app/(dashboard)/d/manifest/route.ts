import { sectionPath } from "@/server/routing/urls";

/**
 * Web app manifest of the dashboard ("Add to Home Screen"). Served at my.<domain>/manifest (or
 * /_dashboard/manifest in preview mode). Public: it holds no store data.
 */
export function GET() {
  const start = sectionPath("dashboard", "/");
  return Response.json(
    {
      id: start,
      name: "Matjari · متجري",
      short_name: "Matjari",
      description: "Manage your store and orders",
      lang: "ar",
      dir: "rtl",
      start_url: start,
      scope: start,
      display: "standalone",
      background_color: "#fbf7f4",
      theme_color: "#8e1f35",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
