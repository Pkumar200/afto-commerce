/**
 * browser.js
 * ----------
 * Playwright launcher + page factory with sensible defaults:
 * - Chromium (stable for scraping)
 * - Timeout configuration
 * - Light anti-bot hygiene (UA + locale + timezone)
 * - Request instrumentation hooks for debugging
 */

const { chromium } = require("playwright");

function createRequestFilters() {
  /**
   * Non-essential endpoints that frequently fail/abort during scraping.
   * We proactively block them to reduce noise and avoid extra traffic.
   *
   * Keep this list conservative: only analytics/ads/accelerated checkout.
   */
  const patterns = [
    /\/\.well-known\/shopify\/monorail\//i,
    /\/api\/collect/i,
    /accelerated_checkout/i,
    /\/shopify_pay\//i,
    /cdn\.shopify\.com\/s\/trekkie/i,
    /googletagmanager\.com/i,
    /google-analytics\.com/i,
    /facebook\.com\/tr/i,
  ];

  const shouldIgnoreUrl = (url) => patterns.some((re) => re.test(url));

  return { shouldIgnoreUrl };
}

async function createBrowser({ headless = true, logger }) {
  /**
   * Keep args conservative: avoid aggressive "stealth" packages that
   * can break sites. Instead, rely on pacing + retries + stable selectors.
   */
  const browser = await chromium.launch({
    headless,
  });

  if (logger) logger.info("browser launched", { headless });
  return browser;
}

async function createContext(browser, { baseUrl, navigationTimeoutMs, logger }) {
  const { shouldIgnoreUrl } = createRequestFilters();

  const context = await browser.newContext({
    locale: "en-CA",
    timezoneId: "America/Toronto",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    baseURL: baseUrl,
    viewport: { width: 1365, height: 900 },
  });

  // Reduce noise + traffic by blocking known non-essential analytics/ad endpoints.
  // This also prevents "requestfailed net::ERR_ABORTED" spam for those URLs.
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (shouldIgnoreUrl(url)) return route.abort();
    return route.continue();
  });

  context.setDefaultTimeout(navigationTimeoutMs);
  context.setDefaultNavigationTimeout(navigationTimeoutMs);

  if (logger) {
    context.on("page", (p) => {
      p.on("console", (m) => {
        if (m.type() !== "error") return;

        const text = (m.text() || "").trim();

        // Suppress common noisy errors from intentionally blocked resources.
        // We only ignore the *generic* variants; anything with additional context stays visible.
        const genericFailedToLoad =
          text === "Failed to load resource: net::ERR_FAILED" ||
          text === "Failed to load resource: net::ERR_ABORTED";

        const isBareNetError = text === "net::ERR_FAILED" || text === "net::ERR_ABORTED";

        if (genericFailedToLoad || isBareNetError) return;

        // Suppress Shopify analytics ("monorail"/Shopify Pay) errors. These are expected when we
        // block or abort tracking endpoints and are not relevant to scraping.
        const isMonorailNoise =
          /monorail/i.test(text) ||
          /MonorailRequestError/i.test(text) ||
          /shopify_pay/i.test(text) ||
          /shopifycloud/i.test(text) ||
          /cdn\.shopify\.com/i.test(text);
        if (isMonorailNoise) return;

        // If the message doesn't include meaningful details (URL-ish content or more text),
        // don't elevate it to warn.
        const looksLikeUrl = /https?:\/\//i.test(text) || /\bwww\./i.test(text);
        const meaningful = looksLikeUrl || text.length > 60;
        if (!meaningful) return;

        logger.warn("page console error", { text });
      });
      p.on("pageerror", (err) => logger.warn("pageerror", { error: String(err) }));
    });
  }

  return context;
}

async function newPage(context, { logger } = {}) {
  const page = await context.newPage();

  if (logger) {
    const { shouldIgnoreUrl } = createRequestFilters();

    page.on("requestfailed", (req) => {
      const url = req.url();
      if (shouldIgnoreUrl(url)) return;

      // Only log "real" failures relevant to scraping: document navigations / HTML loads.
      const isDocument = req.resourceType() === "document" || req.isNavigationRequest();
      if (!isDocument) return;

      logger.warn("request failed", { url, failure: req.failure() });
    });
    page.on("response", (res) => {
      const status = res.status();
      if (status < 400) return;

      const url = res.url();
      if (shouldIgnoreUrl(url)) return;

      const req = res.request();
      const isDocument = req.resourceType() === "document" || req.isNavigationRequest();
      if (!isDocument) return;

      logger.warn("bad response", { url, status });
    });
  }

  return page;
}

module.exports = {
  createBrowser,
  createContext,
  newPage,
};

