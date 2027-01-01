import { expect, test } from "@playwright/test";

test.describe("Public pages, SEO rules, PWA manifest, and auth guards", () => {
  test("renders Bangla landing page and links to privacy & terms drafts", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText("আমার হিসাব").first()).toBeVisible();
    await expect(
      page.getByRole("link", { name: "গোপনীয়তা নীতি (খসড়া)" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "ব্যবহারের শর্তাবলী (খসড়া)" }),
    ).toBeVisible();

    await page.goto("/privacy");
    await expect(page.getByText("খসড়া (DRAFT)")).toBeVisible();

    await page.goto("/terms");
    await expect(page.getByText("খসড়া (DRAFT)")).toBeVisible();
  });

  test("redirects unauthenticated users away from /dashboard and /admin", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login|\/dashboard/);
  });

  test("serves robots.txt blocking private routes and valid PWA manifest", async ({
    request,
  }) => {
    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain("Disallow: /dashboard");
    expect(robotsTxt).toContain("Disallow: /admin");
    expect(robotsTxt).toContain("Disallow: /api/");

    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      short_name: string;
      display: string;
    };
    expect(manifest.short_name).toBe("আমার হিসাব");
    expect(manifest.display).toBe("standalone");
  });
});
