/**
 * index.js
 * --------
 * Simple, clear 4-phase scraper (no recursive subcategory discovery).
 *
 * PHASE 1: Visit homepage once and extract category URLs from the main navigation/menu only.
 * PHASE 2: For each category URL, collect product URLs (scroll lazy load + pagination).
 * PHASE 3: For each product URL, scrape product details.
 * PHASE 4: Save results grouped by category (checkpoint after each category).
 */

require("dotenv").config();

const path = require("node:path");
const fs = require("fs-extra");
// p-limit is ESM in newer versions; in CommonJS we may need `.default`.
// This keeps the project compatible without switching the whole repo to ESM.
const pLimitMod = require("p-limit");
const pLimit = pLimitMod && typeof pLimitMod === "function" ? pLimitMod : pLimitMod.default;
const { v4: uuidv4 } = require("uuid");

const { createBrowser, createContext, newPage } = require("./browser");
const {
  availabilityFromText,
  createLogger,
  createRateLimiter,
  isPageAlive,
  normalizeWhitespace,
  parsePrice,
  safeEvaluate,
  safeJoin,
  scrollToLoadAll,
  toAbsoluteUrl,
  uniqueStrings,
  withRetries,
} = require("./utils");

function readConfig() {
  /**
   * Environment-configured scraper settings.
   */
  const BASE_URL = process.env.BASE_URL || "https://bombaygrocers.ca";
  const MAX_CONCURRENCY = Number.parseInt(process.env.MAX_CONCURRENCY || "4", 10);
  const OUTPUT_PATH = process.env.OUTPUT_PATH || "output/products.json";
  const MIN_REQUEST_DELAY_MS = Number.parseInt(process.env.MIN_REQUEST_DELAY_MS || "300", 10);
  const MAX_REQUEST_DELAY_MS = Number.parseInt(process.env.MAX_REQUEST_DELAY_MS || "900", 10);
  const NAVIGATION_TIMEOUT_MS = Number.parseInt(process.env.NAVIGATION_TIMEOUT_MS || "60000", 10);
  const TEST_MODE = String(process.env.TEST_MODE || "false").toLowerCase() === "true";

  return {
    baseUrl: BASE_URL.replace(/\/$/, ""),
    maxConcurrency: Number.isFinite(MAX_CONCURRENCY) ? Math.max(1, MAX_CONCURRENCY) : 4,
    outputPath: OUTPUT_PATH,
    minDelayMs: MIN_REQUEST_DELAY_MS,
    maxDelayMs: MAX_REQUEST_DELAY_MS,
    navigationTimeoutMs: NAVIGATION_TIMEOUT_MS,
    testMode: TEST_MODE,
  };
}

function groupByCategory(products) {
  const map = new Map(); // key = category
  for (const p of products) {
    const cat = p.category || "Unknown";
    if (!map.has(cat)) map.set(cat, { category: cat, subcategory: null, products: [] });
    map.get(cat).products.push({
      id: p.id,
      name: p.name,
      description: p.description,
      price: p.price,
      currency: p.currency,
      images: p.images,
      availability: p.availability,
      sku: p.sku,
    });
  }
  return [...map.values()].sort((a, b) => a.category.localeCompare(b.category));
}

function looksLikeCategoryUrl(url) {
  if (!url) return false;
  const u = url.toLowerCase();
  return u.includes("/collections/") || u.includes("/collection/") || u.includes("/categories/");
}

function looksLikeProductUrl(url) {
  if (!url) return false;
  const u = url.toLowerCase();
  return u.includes("/products/") || u.includes("/product/");
}

function phaseBanner(text) {
  // Plain text progress banner as requested.
  // eslint-disable-next-line no-console
  console.log(`\n=== ${text} ===\n`);
}

async function extractHomepageNavCategories(page, { baseUrl }) {
  /**
   * PHASE 1: only homepage main navigation/menu.
   * We restrict anchors to those inside header/nav to avoid pulling in the entire page.
   */
  const links =
    (await safeEvaluate(
      page,
      () => {
        const anchors = Array.from(document.querySelectorAll("header a[href], nav a[href]"));
        return anchors.map((a) => ({
          href: a.getAttribute("href"),
          text: (a.textContent || "").trim(),
        }));
      },
      []
    )) || [];

  const cleaned = links
    .map((x) => ({
      url: toAbsoluteUrl(baseUrl, x.href),
      name: normalizeWhitespace(x.text),
    }))
    .filter((x) => x.url && x.name)
    .filter((x) => looksLikeCategoryUrl(x.url))
    // Remove obvious non-category utility links.
    .filter((x) => !/account|login|cart|search/i.test(x.url));

  // Deduplicate by URL, keep first name.
  const map = new Map();
  for (const c of cleaned) {
    if (!map.has(c.url)) map.set(c.url, c.name);
  }

  return [...map.entries()].map(([url, name]) => ({ url, name }));
}

async function findNextPageUrl(page, { baseUrl }) {
  const nextHref = await safeEvaluate(
    page,
    () => {
      const relNext = document.querySelector('a[rel="next"][href]');
      if (relNext) return relNext.getAttribute("href");

      const nextByText = Array.from(document.querySelectorAll("a[href], button"))
        .map((el) => ({ el, text: (el.textContent || "").trim().toLowerCase() }))
        .find((x) => x.text === "next" || x.text === "next page" || x.text === ">" || x.text === "→");

      if (!nextByText) return null;
      const el = nextByText.el;
      if (el.tagName.toLowerCase() === "a") return el.getAttribute("href");
      const a = el.closest("a[href]");
      return a ? a.getAttribute("href") : null;
    },
    null
  );
  return toAbsoluteUrl(baseUrl, nextHref);
}

async function collectProductUrlsFromCategory(page, { baseUrl, categoryUrl, limiter, logger }) {
  /**
   * PHASE 2: visit the category page, scroll to load, collect product URLs, paginate.
   */
  const visited = new Set();
  const products = new Set();

  let url = categoryUrl;
  while (url && !visited.has(url)) {
    visited.add(url);

    await limiter.wait("navigate category");
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);

    await scrollToLoadAll(page, { logger });

    const hrefs =
      (await safeEvaluate(
        page,
        () => Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href")).filter(Boolean),
        []
      )) || [];

    for (const h of hrefs) {
      const abs = toAbsoluteUrl(baseUrl, h);
      if (abs && looksLikeProductUrl(abs)) products.add(abs);
    }

    const nextUrl = await findNextPageUrl(page, { baseUrl });
    url = nextUrl && !visited.has(nextUrl) ? nextUrl : null;
  }

  return [...products];
}

async function scrapeProductDetails(page, { baseUrl, productUrl, limiter }) {
  /**
   * PHASE 3: visit product page and extract required fields with fallbacks.
   */
  await limiter.wait("navigate product");
  await page.goto(productUrl, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => undefined);

  const data =
    (await safeEvaluate(
      page,
      () => {
        const text = (sel) => (document.querySelector(sel)?.textContent || "").trim();
        const attr = (sel, a) => document.querySelector(sel)?.getAttribute(a) || null;

        // JSON-LD (best signal)
        const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
        const parsed = [];
        for (const s of scripts) {
          try {
            parsed.push(JSON.parse(s.textContent || "null"));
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
        const jsonLdProduct = all.find((o) => o && (o["@type"] === "Product" || (Array.isArray(o["@type"]) && o["@type"].includes("Product"))));

        const jsonLdImages = (() => {
          const img = jsonLdProduct && jsonLdProduct.image;
          if (!img) return [];
          if (Array.isArray(img)) return img;
          return [img];
        })();

        const ogTitle = attr('meta[property="og:title"]', "content");
        const ogDesc = attr('meta[property="og:description"]', "content");
        const ogImage = attr('meta[property="og:image"]', "content");
        const ogCurrency = attr('meta[property="product:price:currency"]', "content");
        const ogPrice = attr('meta[property="product:price:amount"]', "content");

        const name =
          (jsonLdProduct && jsonLdProduct.name) ||
          ogTitle ||
          text("h1") ||
          text(".product__title") ||
          text(".product-title") ||
          null;

        const description =
          (jsonLdProduct && jsonLdProduct.description) ||
          ogDesc ||
          text(".product__description") ||
          text(".product-description") ||
          text(".rte") ||
          null;

        const priceText = ogPrice || text(".price") || text(".product__price") || text(".money") || null;
        const currency = ogCurrency || (jsonLdProduct?.offers?.priceCurrency || jsonLdProduct?.offers?.[0]?.priceCurrency) || "CAD";

        const sku =
          (jsonLdProduct && jsonLdProduct.sku) ||
          text(".sku") ||
          text(".product__sku") ||
          text(".product-single__sku") ||
          null;

        const availabilityText =
          (jsonLdProduct?.offers?.availability || jsonLdProduct?.offers?.[0]?.availability || "") ||
          text(".availability") ||
          text(".product-form__inventory") ||
          "";

        const imgs = Array.from(document.querySelectorAll("img"))
          .map((img) => img.getAttribute("src") || img.getAttribute("data-src") || img.getAttribute("data-lazy"))
          .filter(Boolean);

        return {
          name,
          description,
          priceText,
          currency,
          sku,
          availabilityText,
          images: [...jsonLdImages, ogImage, ...imgs].filter(Boolean),
        };
      },
      null
    )) || null;

  if (!data) return null;

  const name = normalizeWhitespace(data.name);
  const description = normalizeWhitespace(data.description);
  const price = parsePrice(data.priceText);
  const currency = normalizeWhitespace(data.currency) || "CAD";
  const sku = normalizeWhitespace(data.sku) || null;
  const availability = availabilityFromText(data.availabilityText) || "in_stock";
  const images = uniqueStrings((data.images || []).map((u) => toAbsoluteUrl(baseUrl, u)).filter(Boolean));

  return {
    id: uuidv4(),
    name: name || null,
    description: description || null,
    price: price ?? null,
    currency,
    images,
    availability,
    sku,
    url: productUrl,
  };
}

async function main() {
  const config = readConfig();
  const logger = createLogger({ prefix: "bombaygrocers" });

  const limiter = createRateLimiter({
    minDelayMs: config.minDelayMs,
    maxDelayMs: config.maxDelayMs,
    logger,
  });

  const browser = await createBrowser({ headless: true, logger });
  const context = await createContext(browser, {
    baseUrl: config.baseUrl,
    navigationTimeoutMs: config.navigationTimeoutMs,
    logger,
  });

  const homePage = await newPage(context, { logger });

  try {
    const outputAbs = path.isAbsolute(config.outputPath)
      ? config.outputPath
      : safeJoin(__dirname, "..", config.outputPath);

    async function writePartial(products) {
      const grouped = groupByCategory(products);
      await fs.ensureDir(path.dirname(outputAbs));
      await fs.writeJson(outputAbs, grouped, { spaces: 2 });
      logger.info("partial output written", { products: products.length, grouped: grouped.length, output: outputAbs });
    }

    phaseBanner("PHASE 1 START: extract categories from homepage navigation");

    await limiter.wait("navigate homepage");
    await homePage.goto(config.baseUrl, { waitUntil: "domcontentloaded" });
    await homePage.waitForLoadState("networkidle").catch(() => undefined);

    let categories = await extractHomepageNavCategories(homePage, { baseUrl: config.baseUrl });
    if (config.testMode) categories = categories.slice(0, 3);

    // eslint-disable-next-line no-console
    console.log(`PHASE 1 DONE: found ${categories.length} categories`);

    const allResults = [];
    const globalSeenProducts = new Set();

    phaseBanner("PHASE 2 START: collect product URLs per category");

    for (let i = 0; i < categories.length; i += 1) {
      const cat = categories[i];
      const categoryName = cat.name;
      const categoryUrl = cat.url;

      let categoryPage = await newPage(context, { logger });
      let dead = false;
      categoryPage.on("crash", () => {
        dead = true;
        logger.warn("category page crashed", { category: categoryName, url: categoryUrl });
      });
      categoryPage.on("close", () => {
        dead = true;
        logger.warn("category page closed", { category: categoryName, url: categoryUrl });
      });

      try {
        const productUrls = await withRetries(
          async ({ attempt }) => {
            if (dead || !(await isPageAlive(categoryPage))) {
              await categoryPage.close().catch(() => undefined);
              dead = false;
              categoryPage = await newPage(context, { logger });
              categoryPage.on("crash", () => {
                dead = true;
                logger.warn("category page crashed", { category: categoryName, attempt, url: categoryUrl });
              });
              categoryPage.on("close", () => {
                dead = true;
                logger.warn("category page closed", { category: categoryName, attempt, url: categoryUrl });
              });
            }
            return collectProductUrlsFromCategory(categoryPage, {
              baseUrl: config.baseUrl,
              categoryUrl,
              limiter,
              logger,
            });
          },
          { retries: 3, logger }
        );

        const deduped = productUrls.filter((u) => !globalSeenProducts.has(u));
        for (const u of deduped) globalSeenProducts.add(u);

        const limited = config.testMode ? deduped.slice(0, 5) : deduped;

        // eslint-disable-next-line no-console
        console.log(`Category ${i + 1}/${categories.length}: found ${limited.length} products (${categoryName})`);

        phaseBanner(`PHASE 3 START: scrape products for category "${categoryName}"`);

        const limit = pLimit(config.maxConcurrency);

        await Promise.all(
          limited.map((productUrl) =>
            limit(async () => {
              const productPage = await newPage(context, { logger });
              try {
                const product = await withRetries(
                  async () => {
                    const alive = await isPageAlive(productPage);
                    if (!alive) throw new Error("product page not alive");
                    return scrapeProductDetails(productPage, {
                      baseUrl: config.baseUrl,
                      productUrl,
                      limiter,
                    });
                  },
                  { retries: 3, logger }
                );

                if (!product) return;

                const row = {
                  ...product,
                  category: categoryName,
                };
                allResults.push(row);

                // eslint-disable-next-line no-console
                console.log(`Product scraped: ${row.name || "(no name)"}`);
              } catch (err) {
                logger.warn("product skipped after retries", { url: productUrl, category: categoryName, error: String(err) });
              } finally {
                await productPage.close().catch(() => undefined);
              }
            })
          )
        );

        // Save partial results after every category completes.
        await writePartial(allResults);
      } catch (err) {
        logger.error("category failed; continuing", { category: categoryName, url: categoryUrl, error: String(err) });
        await writePartial(allResults).catch(() => undefined);
      } finally {
        await categoryPage.close().catch(() => undefined);
      }
    }

    phaseBanner("PHASE 4 START: final save");
    await writePartial(allResults);

    // eslint-disable-next-line no-console
    console.log(`DONE: ${allResults.length} products saved`);
  } finally {
    await homePage.close().catch(() => undefined);
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exitCode = 1;
});

