/**
 * categoryParser.js
 * -----------------
 * Responsibilities:
 * - Discover category and subcategory links across the site (best-effort heuristics)
 * - For each (category, subcategory) page: collect all product URLs
 * - Handle pagination patterns and lazy-loaded grids
 *
 * Notes on "production-ready" scraping:
 * - Sites change. We implement layered fallbacks:
 *   1) Use semantic/Shopify-ish link patterns when present
 *   2) Prefer links that look like collection/category pages
 *   3) Validate by checking that the destination page contains product-card links
 */

const {
  isPageAlive,
  normalizeWhitespace,
  safeEvaluate,
  scrollToLoadAll,
  toAbsoluteUrl,
  uniqueStrings,
  withRetries,
} = require("./utils");

function looksLikeCategoryUrl(url) {
  if (!url) return false;
  const u = url.toLowerCase();
  // Common patterns for Shopify / theme routes
  return u.includes("/collections/") || u.includes("/collection/") || u.includes("/categories/");
}

function looksLikeProductUrl(url) {
  if (!url) return false;
  const u = url.toLowerCase();
  return u.includes("/products/") || u.includes("/product/");
}

async function extractNavCategoryLinks(page, { baseUrl, logger }) {
  /**
   * Try to gather candidate category links from:
   * - header nav menus
   * - sidebar menus
   * - footer menus
   * Then filter to likely collection/category routes.
   */
  const hrefs =
    (await safeEvaluate(
      page,
      () => {
        const anchors = Array.from(document.querySelectorAll("a[href]"));
        return anchors
          .map((a) => ({ href: a.getAttribute("href"), text: a.textContent || "" }))
          .filter((x) => x.href && x.href.trim().length > 0);
      },
      []
    )) || [];

  const candidates = hrefs
    .map(({ href, text }) => ({
      url: href,
      text: normalizeWhitespace(text),
    }))
    .filter((x) => x.text.length > 0)
    .map((x) => ({ ...x, url: toAbsoluteUrl(baseUrl, x.url) }))
    .filter((x) => x.url && looksLikeCategoryUrl(x.url));

  // Deduplicate by URL; keep first label
  const map = new Map();
  for (const c of candidates) {
    if (!map.has(c.url)) map.set(c.url, c.text);
  }

  const links = [...map.entries()].map(([url, text]) => ({ url, text }));
  if (logger) logger.info("category candidates discovered", { count: links.length });
  return links;
}

async function extractProductLinksFromListing(page, { baseUrl }) {
  /**
   * Extract product detail links from the current listing page.
   * We intentionally accept a broad set of anchors then filter by patterns.
   */
  const hrefs =
    (await safeEvaluate(
      page,
      () => {
        const anchors = Array.from(document.querySelectorAll("a[href]"));
        return anchors.map((a) => a.getAttribute("href")).filter(Boolean);
      },
      []
    )) || [];

  const productUrls = hrefs
    .map((h) => toAbsoluteUrl(baseUrl, h))
    .filter((u) => u && looksLikeProductUrl(u));

  return uniqueStrings(productUrls);
}

async function findNextPageUrl(page, { baseUrl }) {
  /**
   * Pagination heuristics:
   * - rel="next"
   * - anchor/button containing "Next"
   * - common query params (?page=2)
   */
  const nextHref = await safeEvaluate(
    page,
    () => {
      const relNext = document.querySelector('a[rel="next"][href]');
      if (relNext) return relNext.getAttribute("href");

      const nextByText = Array.from(document.querySelectorAll("a[href], button"))
        .map((el) => {
          const text = (el.textContent || "").trim().toLowerCase();
          return { el, text };
        })
        .find((x) => x.text === "next" || x.text === "next page" || x.text === ">" || x.text === "→");

      if (!nextByText) return null;
      const el = nextByText.el;
      if (el.tagName.toLowerCase() === "a") return el.getAttribute("href");
      // If it's a button, try to find a nearby anchor (some themes wrap it)
      const a = el.closest("a[href]");
      return a ? a.getAttribute("href") : null;
    },
    null
  );

  return toAbsoluteUrl(baseUrl, nextHref);
}

async function collectProductsForCategoryPage(page, categoryObj, { baseUrl, logger, limiter }) {
  /**
   * Crawl one listing page (category/subcategory) through pagination.
   * Returns a unique list of product URLs.
   */
  const visited = new Set();
  const products = new Set();

  let url = categoryObj.url;

  while (url && !visited.has(url)) {
    visited.add(url);

    const { nextUrl } = await withRetries(
      async ({ attempt }) => {
        const alive = await isPageAlive(page);
        if (!alive) throw new Error("listing page not alive");

        await limiter.wait("navigate listing page");
        if (logger)
          logger.info("open listing page", {
            url,
            attempt,
            category: categoryObj.category,
            subcategory: categoryObj.subcategory,
          });

        await page.goto(url, { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("networkidle").catch(() => undefined);

        // Attempt to load lazy grids before extracting links.
        await scrollToLoadAll(page, { logger });

        const urlsOnPage = await extractProductLinksFromListing(page, { baseUrl });
        for (const u of urlsOnPage) products.add(u);

        const n = await findNextPageUrl(page, { baseUrl });
        return { nextUrl: n };
      },
      { retries: 3, logger }
    );

    url = nextUrl && !visited.has(nextUrl) ? nextUrl : null;
  }

  const list = [...products];
  if (logger) logger.info("collected product links", {
    category: categoryObj.category,
    subcategory: categoryObj.subcategory,
    count: list.length,
  });
  return list;
}

async function refineToSubcategories(page, categoryLink, { baseUrl, logger, limiter }) {
  /**
   * Some sites expose subcategories inside category pages.
   * We attempt to discover nested collection links from within the category page.
   *
   * If none are found, treat the category page as a "subcategory" itself.
   */
  await limiter.wait("navigate category page");
  await page.goto(categoryLink.url, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => undefined);

  const subLinks =
    (await safeEvaluate(
      page,
      () => {
        // Try to avoid site-wide navigation links by preferring anchors that
        // are NOT inside header/nav/footer.
        const anchors = Array.from(document.querySelectorAll("a[href]")).filter((a) => {
          const inGlobalNav = a.closest("header, nav, footer");
          return !inGlobalNav;
        });
        return anchors.map((a) => ({
          href: a.getAttribute("href"),
          text: a.textContent || "",
        }));
      },
      []
    )) || [];

  const subs = subLinks
    .map((x) => ({ url: toAbsoluteUrl(baseUrl, x.href), text: normalizeWhitespace(x.text) }))
    .filter((x) => x.url && x.text)
    .filter((x) => looksLikeCategoryUrl(x.url))
    // remove self-link and duplicates
    .filter((x) => x.url !== categoryLink.url);

  const unique = [];
  const seen = new Set();
  for (const s of subs) {
    if (!seen.has(s.url)) {
      seen.add(s.url);
      unique.push(s);
    }
  }

  // If we found many, they may include unrelated navigation links.
  // We keep only those that appear to be "deeper" (URL path longer).
  const filtered = unique.filter((s) => s.url.split("/").length >= categoryLink.url.split("/").length);

  // Safety valve: if we still see a huge number of "subcategories", it's almost
  // certainly a false-positive (e.g. repeated product grid links or promo blocks).
  // In that case, treat the category page as the leaf page.
  if (filtered.length > 25) {
    if (logger) logger.warn("too many subcategory candidates; falling back to category as leaf", {
      category: categoryLink.text,
      count: filtered.length,
      url: categoryLink.url,
    });
    return [
      {
        category: categoryLink.text,
        subcategory: categoryLink.text,
        url: categoryLink.url,
      },
    ];
  }

  if (filtered.length === 0) {
    return [
      {
        category: categoryLink.text,
        subcategory: categoryLink.text,
        url: categoryLink.url,
      },
    ];
  }

  if (logger) logger.info("subcategories discovered", { category: categoryLink.text, count: filtered.length });
  return filtered.map((s) => ({
    category: categoryLink.text,
    subcategory: s.text,
    url: s.url,
  }));
}

async function discoverAllCategoryPages(page, { baseUrl, logger, limiter }) {
  /**
   * High-level discovery:
   * - Open homepage
   * - Find candidate category links
   * - For each category link, find potential subcategories (or use the category page itself)
   */
  await limiter.wait("navigate homepage");
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => undefined);

  const categoryLinks = await extractNavCategoryLinks(page, { baseUrl, logger });

  // If discovery fails, fall back to a common Shopify "all collections" page.
  const fallbacks = [
    `${baseUrl.replace(/\/$/, "")}/collections`,
    `${baseUrl.replace(/\/$/, "")}/collections/all`,
  ];

  const finalLinks = categoryLinks.length
    ? categoryLinks
    : fallbacks.map((u) => ({ url: u, text: "Collections" }));

  const pages = [];
  for (const link of finalLinks) {
    const subs = await withRetries(
      () => refineToSubcategories(page, link, { baseUrl, logger, limiter }),
      { retries: 3, logger }
    ).catch((err) => {
      if (logger) logger.warn("failed to refine category", { url: link.url, error: String(err) });
      return [
        {
          category: link.text,
          subcategory: link.text,
          url: link.url,
        },
      ];
    });
    pages.push(...subs);
  }

  // Deduplicate by URL (same subcategory might be found multiple times).
  const uniq = [];
  const seen = new Set();
  for (const p of pages) {
    if (!seen.has(p.url)) {
      seen.add(p.url);
      uniq.push(p);
    }
  }

  if (logger) logger.info("category pages ready", { count: uniq.length });
  return uniq;
}

module.exports = {
  collectProductsForCategoryPage,
  discoverAllCategoryPages,
};

