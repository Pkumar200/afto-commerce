/**
 * productParser.js
 * ----------------
 * Responsibilities:
 * - Given a product detail URL, extract normalized product fields:
 *   id, name, description, price, currency, images, availability, sku, category, subcategory
 *
 * Extraction strategy (layered, best-effort):
 * - JSON-LD product schema when present
 * - OpenGraph tags (og:title, og:image)
 * - Common e-commerce selectors (Shopify-ish themes)
 *
 * Important:
 * - Scraping is inherently brittle. This module is intentionally defensive:
 *   missing fields become null/empty rather than crashing the whole run.
 */

const { v4: uuidv4 } = require("uuid");

const {
  availabilityFromText,
  isPageAlive,
  normalizeWhitespace,
  parsePrice,
  safeEvaluate,
  sanitizeSku,
  toAbsoluteUrl,
  uniqueStrings,
  withRetries,
} = require("./utils");

async function extractJsonLdProduct(page) {
  return safeEvaluate(
    page,
    () => {
      const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
      const parsed = [];
      for (const s of scripts) {
        try {
          const data = JSON.parse(s.textContent || "null");
          parsed.push(data);
        } catch {
          // ignore
        }
      }

      const flatten = (x) => {
        if (!x) return [];
        if (Array.isArray(x)) return x.flatMap(flatten);
        if (x["@graph"] && Array.isArray(x["@graph"])) return x["@graph"].flatMap(flatten);
        return [x];
      };

      const all = parsed.flatMap(flatten);
      const product = all.find(
        (o) =>
          o && (o["@type"] === "Product" || (Array.isArray(o["@type"]) && o["@type"].includes("Product")))
      );
      return product || null;
    },
    null
  );
}

async function extractMeta(page) {
  return safeEvaluate(
    page,
    () => {
      const get = (selector, attr = "content") => {
        const el = document.querySelector(selector);
        if (!el) return null;
        return el.getAttribute(attr);
      };
      return {
        ogTitle: get('meta[property="og:title"]'),
        ogDescription: get('meta[property="og:description"]'),
        ogImage: get('meta[property="og:image"]'),
        currency: get('meta[property="product:price:currency"]'),
        price: get('meta[property="product:price:amount"]'),
      };
    },
    {
      ogTitle: null,
      ogDescription: null,
      ogImage: null,
      currency: null,
      price: null,
    }
  );
}

async function extractTextBySelectors(page, selectors) {
  for (const sel of selectors) {
    const t = await page.locator(sel).first().textContent().catch(() => null);
    const v = normalizeWhitespace(t);
    if (v) return v;
  }
  return null;
}

async function extractAllImages(page, { baseUrl }) {
  const srcs =
    (await safeEvaluate(
      page,
      () => {
        const imgs = Array.from(document.querySelectorAll("img"));
        const urls = imgs
          .map(
            (img) =>
              img.getAttribute("src") ||
              img.getAttribute("data-src") ||
              img.getAttribute("data-lazy") ||
              img.getAttribute("data-original")
          )
          .filter(Boolean);
        return urls;
      },
      []
    )) || [];
  return uniqueStrings(srcs.map((s) => toAbsoluteUrl(baseUrl, s)).filter(Boolean));
}

async function parseProductFromPage(page, { url, baseUrl, category, subcategory }) {
  const jsonLd = await extractJsonLdProduct(page);
  const meta = await extractMeta(page);

  const name =
    normalizeWhitespace(jsonLd && (jsonLd.name || (Array.isArray(jsonLd) ? jsonLd[0]?.name : null))) ||
    normalizeWhitespace(meta.ogTitle) ||
    (await extractTextBySelectors(page, [
      "h1",
      '[data-testid="product-title"]',
      ".product__title",
      ".product-title",
      ".product-single__title",
    ]));

  const description =
    normalizeWhitespace(jsonLd && (jsonLd.description || null)) ||
    normalizeWhitespace(meta.ogDescription) ||
    (await extractTextBySelectors(page, [
      '[data-testid="product-description"]',
      ".product__description",
      ".product-description",
      ".product-single__description",
      ".rte",
    ]));

  // Price and currency
  const currency =
    normalizeWhitespace(meta.currency) ||
    normalizeWhitespace((jsonLd && jsonLd.offers && (jsonLd.offers.priceCurrency || jsonLd.offers[0]?.priceCurrency)) || null) ||
    "CAD";

  const price =
    parsePrice(meta.price) ||
    parsePrice((jsonLd && jsonLd.offers && (jsonLd.offers.price || jsonLd.offers[0]?.price)) || null) ||
    parsePrice(
      await extractTextBySelectors(page, [
        '[data-testid="product-price"]',
        ".price",
        ".product__price",
        ".product-price",
        ".price-item--regular",
        ".money",
      ])
    );

  // SKU
  const sku =
    sanitizeSku((jsonLd && (jsonLd.sku || null)) || null) ||
    sanitizeSku(
      await extractTextBySelectors(page, [
        '[data-testid="sku"]',
        ".sku",
        ".product__sku",
        ".product-single__sku",
      ])
    );

  // Availability
  const availability =
    availabilityFromText(
      normalizeWhitespace(
        (jsonLd &&
          jsonLd.offers &&
          (jsonLd.offers.availability || jsonLd.offers[0]?.availability || "")) ||
          ""
      )
    ) ||
    availabilityFromText(
      await extractTextBySelectors(page, [
        '[data-testid="availability"]',
        ".availability",
        ".product__inventory",
        ".product-form__inventory",
        ".product__stock",
      ])
    ) ||
    "in_stock";

  // Images: prefer JSON-LD then meta then page scan
  const jsonLdImages = (() => {
    const img = jsonLd && jsonLd.image;
    if (!img) return [];
    if (Array.isArray(img)) return img;
    return [img];
  })();

  const images = uniqueStrings(
    [
      ...jsonLdImages.map((s) => toAbsoluteUrl(baseUrl, s)).filter(Boolean),
      toAbsoluteUrl(baseUrl, meta.ogImage),
      ...(await extractAllImages(page, { baseUrl })),
    ].filter(Boolean)
  );

  return {
    id: uuidv4(),
    name: name || null,
    description: description || null,
    price: price ?? null,
    currency: currency || "CAD",
    images,
    availability,
    sku: sku || null,
    category,
    subcategory,
    url,
  };
}

async function scrapeProduct(context, { url, baseUrl, category, subcategory, logger, limiter, newPage }) {
  return withRetries(
    async ({ attempt }) => {
      await limiter.wait("navigate product page");
      if (logger) logger.info("open product page", { url, attempt, category, subcategory });

      // Always use a fresh page per attempt to recover from "target closed" crashes.
      let page = await newPage(context, { logger });
      let pageOk = true;

      const markDead = (evt) => {
        pageOk = false;
        if (logger) logger.warn("product page died", { url, event: evt });
      };
      page.on("crash", () => markDead("crash"));
      page.on("close", () => markDead("close"));

      try {
        await page.goto(url, { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("networkidle").catch(() => undefined);

        const alive = await isPageAlive(page);
        if (!alive || !pageOk) throw new Error("product page not alive");

        return await parseProductFromPage(page, { url, baseUrl, category, subcategory });
      } finally {
        await page.close().catch(() => undefined);
      }
    },
    { retries: 3, logger }
  );
}

module.exports = {
  scrapeProduct,
};

