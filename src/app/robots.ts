import type { MetadataRoute } from "next";

/**
 * Section 10: Search engines may index ONLY the landing (/), privacy (/privacy),
 * and terms (/terms) pages.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL ?? "https://amarhisab.vercel.app";

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/privacy", "/terms"],
        disallow: [
          "/login",
          "/signup",
          "/verify-email",
          "/forgot-password",
          "/reset-password",
          "/cancel-deletion",
          "/onboarding",
          "/dashboard",
          "/accounts",
          "/transactions",
          "/categories",
          "/loans",
          "/budgets",
          "/recurring",
          "/goals",
          "/reports",
          "/more",
          "/settings",
          "/admin",
          "/api/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
