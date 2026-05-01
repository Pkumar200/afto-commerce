/**
 * utils.js
 * ----------
 * Shared utilities used across the scraper:
 * - Structured logging
 * - Sleep + randomized jitter
 * - Retry with exponential backoff
 * - Basic rate limiting to reduce blocking risk
 * - Text/price extraction helpers
 */

const path = require("node:path");

function nowIso() {
  return new Date().toISOString();
}

function createLogger({ prefix = "scraper" } = {}) {
  /**
   * Minimal structured logger with consistent timestamps and levels.
   * In production you might swap this for pino/winston, but this keeps deps lean.
   */
  const base = (level, msg, meta) => {
    const line = {
      ts: nowIso(),
      level,
      prefix,
      msg,
      ...(meta ? { meta } : {}),
    };
    // eslint-disable-next-line no-console
    console[level === "error" ? "error" : "log"](JSON.stringify(line));
  };

  return {
    info: (msg, meta) => base("info", msg, meta),
    warn: (msg, meta) => base("warn", msg, meta),
    error: (msg, meta) => base("error", msg, meta),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function randomInt(min, max) {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

async function jitterSleep(minMs, maxMs) {
  const ms = randomInt(minMs, maxMs);
  await sleep(ms);
}

function toAbsoluteUrl(baseUrl, maybeRelative) {
  if (!maybeRelative) return null;
  try {
    return new URL(maybeRelative, baseUrl).toString();
  } catch {
    return null;
  }
}

function normalizeWhitespace(s) {
  return (s || "")
    .replace(/\s+/g, " ")
    .replace(/\u00a0/g, " ")
    .trim();
}

function parsePrice(value) {
  /**
   * Accepts strings like "$4.99", "CAD 4.99", "4.99", etc.
   * Returns number or null.
   */
  if (value == null) return null;
  const s = String(value);
  const cleaned = s.replace(/[^0-9.,-]/g, "").replace(/,/g, "");
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : null;
}

function uniqueStrings(arr) {
  return [...new Set((arr || []).filter(Boolean))];
}

function safeJoin(...parts) {
  return path.normalize(path.join(...parts));
}

function sanitizeSku(sku) {
  const s = normalizeWhitespace(sku);
  return s.length ? s : null;
}

function availabilityFromText(text) {
  const t = normalizeWhitespace(text).toLowerCase();
  if (!t) return null;
  if (t.includes("out of stock") || t.includes("sold out") || t.includes("unavailable"))
    return "out_of_stock";
  if (t.includes("in stock") || t.includes("available")) return "in_stock";
  return null;
}

async function isPageAlive(page) {
  /**
   * A lightweight liveness probe to detect closed/crashed pages.
   * Using `page.title()` is cheap and fails if the target is gone.
   */
  try {
    if (!page) return false;
    await page.title();
    return true;
  } catch {
    return false;
  }
}

async function safeEvaluate(page, fn, fallbackValue = null) {
  /**
   * Guarded `page.evaluate()` helper.
   * - Verifies page is still alive
   * - Catches "Target page/context/browser has been closed" and similar errors
   * - Returns fallbackValue on failure (callers should handle null/empty)
   */
  try {
    const alive = await isPageAlive(page);
    if (!alive) return fallbackValue;
    return await page.evaluate(fn);
  } catch {
    return fallbackValue;
  }
}

async function withRetries(fn, { retries = 3, baseDelayMs = 400, maxDelayMs = 5000, logger } = {}) {
  /**
   * Retry wrapper with exponential backoff + jitter.
   * - retries: total attempts (including the first attempt)
   */
  let attempt = 0;
  let lastErr = null;

  while (attempt < retries) {
    attempt += 1;
    try {
      return await fn({ attempt });
    } catch (err) {
      lastErr = err;
      const isLast = attempt >= retries;
      if (logger) {
        logger.warn("retryable operation failed", {
          attempt,
          retries,
          isLast,
          error: String(err && err.message ? err.message : err),
        });
      }
      if (isLast) break;

      const backoff = clamp(baseDelayMs * Math.pow(2, attempt - 1), baseDelayMs, maxDelayMs);
      const jitter = randomInt(0, Math.floor(backoff * 0.25));
      await sleep(backoff + jitter);
    }
  }

  throw lastErr;
}

function createRateLimiter({ minDelayMs = 250, maxDelayMs = 900, logger } = {}) {
  /**
   * Simple global rate limiter:
   * - Ensures at least one delay (with jitter) between "tokens".
   * - Use `await limiter.wait()` before navigations or heavy actions.
   */
  let chain = Promise.resolve();

  return {
    async wait(reason) {
      chain = chain.then(async () => {
        const delay = randomInt(minDelayMs, maxDelayMs);
        if (logger) logger.info("rate limit wait", { reason, delayMs: delay });
        await sleep(delay);
      });
      return chain;
    },
  };
}

async function scrollToLoadAll(page, { maxScrolls = 25, scrollDelayMs = 250, logger } = {}) {
  /**
   * Many commerce themes lazy-load product grids. We repeatedly scroll down
   * until the scroll height stops growing or we hit maxScrolls.
   */
  let prevHeight = 0;
  for (let i = 0; i < maxScrolls; i += 1) {
    const height = await safeEvaluate(page, () => document.body.scrollHeight, null);
    if (height == null) break;
    if (height === prevHeight) break;
    prevHeight = height;
    await safeEvaluate(page, () => window.scrollTo(0, document.body.scrollHeight), null);
    if (logger) logger.info("scroll for lazy load", { pass: i + 1, height });
    await sleep(scrollDelayMs);
  }
  await safeEvaluate(page, () => window.scrollTo(0, 0), null);
}

module.exports = {
  availabilityFromText,
  createLogger,
  createRateLimiter,
  isPageAlive,
  jitterSleep,
  normalizeWhitespace,
  parsePrice,
  safeJoin,
  safeEvaluate,
  sanitizeSku,
  scrollToLoadAll,
  sleep,
  toAbsoluteUrl,
  uniqueStrings,
  withRetries,
};

