## BombayGrocers.ca Web Scraper (Playwright)

This is a production-grade Node.js scraper that crawls **all categories/subcategories**, collects **all product URLs** (handling **pagination** and **lazy-loaded grids**), then scrapes each product detail page with **concurrency control**, **rate limiting**, and **retry with exponential backoff**.

### Structure

```
scraper/
  src/
    index.js
    browser.js
    categoryParser.js
    productParser.js
    utils.js
  output/
    .gitkeep
  package.json
  .env
  .gitignore
  README.md
```

### Requirements implemented

- **Browser automation**: Playwright (Chromium)
- **Concurrency**: `p-limit` for concurrent product detail scraping
- **Unique IDs**: `uuid` per product record
- **File operations**: `fs-extra`
- **All categories/subcategories**: best-effort discovery + subcategory refinement
- **Pagination**: `rel="next"` and common “Next” controls
- **Lazy loading**: scroll simulation until document height stabilizes
- **Retries**: 3 retries with exponential backoff for navigations/extraction
- **Rate limiting**: jittered delays before navigations to reduce blocking risk
- **Config via env**: `BASE_URL`, `MAX_CONCURRENCY`, `OUTPUT_PATH` (+ optional delays/timeouts)

### Output

The scraper writes a JSON array to `scraper/output/products.json` (or `OUTPUT_PATH`).

Each entry is grouped by category/subcategory:

```json
[
  {
    "category": "Snacks",
    "subcategory": "Chips",
    "products": [
      {
        "id": "unique_id",
        "name": "Product Name",
        "description": "Product description",
        "price": 4.99,
        "currency": "CAD",
        "images": ["url1", "url2"],
        "availability": "in_stock",
        "sku": "SKU123"
      }
    ]
  }
]
```

### Setup

From the repository root:

```bash
cd scraper
npm install
```

> `postinstall` will install the Chromium browser required by Playwright.

### Run

```bash
cd scraper
npm run scrape
```

### Configuration (.env)

The included `.env` is safe to commit (no secrets). You can tweak scraping behavior:

- **BASE_URL**: default `https://bombaygrocers.ca`
- **MAX_CONCURRENCY**: concurrent product detail pages (default `4`)
- **OUTPUT_PATH**: output JSON path (default `output/products.json`)
- **MIN_REQUEST_DELAY_MS / MAX_REQUEST_DELAY_MS**: jitter range before navigations (default `300..900`)
- **NAVIGATION_TIMEOUT_MS**: Playwright navigation/action timeout (default `45000`)

### Implementation notes (how it stays resilient)

- **Category discovery is heuristic**: `src/categoryParser.js` gathers candidate category links from site navigation and filters common collection/category URL patterns.
- **Subcategory refinement**: after opening a category, the parser looks for nested collection links (and falls back to treating the category itself as the subcategory if none are found).
- **Product extraction is layered**: `src/productParser.js` prefers JSON-LD product schema, then OpenGraph meta tags, then common theme selectors.

If the site layout changes, you typically only need to adjust:

- Category URL patterns in `looksLikeCategoryUrl()`
- Product URL patterns in `looksLikeProductUrl()`
- Product field selectors in `parseProductFromPage()`

