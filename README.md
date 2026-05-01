# BombayGrocer — Full Stack Commerce Platform

End-to-end reference implementation: scrape a live Shopify grocery catalog, orchestrate ingest with **Dagster**, serve catalog and search from **PostgreSQL** + **Elasticsearch**, and process marketplace payments with **Stripe Connect** (destination charges and dynamic platform fees).

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph ingest["Data ingest"]
    S[Playwright scraper]
    J[products.json]
    D[Dagster assets]
    S --> J --> D
  end
  subgraph stores["Storage"]
    PG[(PostgreSQL 15)]
    ES[(Elasticsearch 8)]
  end
  subgraph app["Application"]
    N[Next.js App Router]
    API[Route Handlers / API]
    N --> API
  end
  D --> PG
  D --> ES
  PG --> API
  ES --> API
  subgraph pay["Payments"]
    ST[Stripe Connect]
  end
  API --> ST
  N --> ST
```

| Layer | Technology |
|--------|-------------|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS |
| **Runtime** | Node.js 18+ |
| **API & data** | PostgreSQL 15, Elasticsearch 8, `pg`, `@elastic/elasticsearch` |
| **Orchestration** | Dagster 1.x (asset graph + materialization) |
| **Scraper** | Node.js, Playwright (Chromium) |
| **Payments** | Stripe Connect (Checkout Session, destination charges; optional separate-charges flow in API) |
| **Local infra** | Docker Compose (`postgres`, `elasticsearch`; optional `dagster` service) |

---

## Quick Start

### Prerequisites

- **Node.js** 18+
- **Python** 3.11+
- **Docker Desktop** (running) for PostgreSQL and Elasticsearch

### Setup Steps

1. **Clone** this repository and `cd` into the project root (`afto-commerce/`).

2. **Start infrastructure** (Postgres on host port **5433**, Elasticsearch on **9200**):

   ```bash
   docker compose up -d postgres elasticsearch
   ```

3. **Run the scraper** (writes `scraper/output/products.json`):

   ```bash
   cd scraper
   npm install
   npm run scrape
   cd ..
   ```

4. **Run the Dagster pipeline** (materialize all ingest assets).  
   Use a **non-3000** port so it does not collide with the Next.js dev server:

   ```powershell
   cd pipeline
   .\venv\Scripts\activate
   dagster dev -f definitions.py -p 3001
   ```

   On macOS/Linux:

   ```bash
   cd pipeline
   source venv/bin/activate
   dagster dev -f definitions.py -p 3001
   ```

   Then open **http://localhost:3001** → **Jobs** → **`ingest_products`** → launch a run / materialize the asset group (`raw_products` → `transformed_products` → `postgres_loaded` → `elastic_loaded`).

   Ensure `pipeline/.env` points at your host Postgres and Elasticsearch (see [Environment variables](#environment-variables)).

5. **Run the frontend**:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

6. Open **http://localhost:3000** (catalog, search, cart, checkout, `/admin` for demos).

> **Tip:** If the product grid is empty or APIs return DB errors, confirm Docker is running and `docker compose ps` shows healthy `postgres` (and `elasticsearch` for search).

---

## Architecture Explanation

### Scraper (Stage 1)

- **Playwright** drives a headless Chromium session for JS-rendered Shopify pages.
- **Four-phase crawl** (see `scraper/src/index.js`):
  1. **Navigation discovery** — homepage `header` / `nav` links only (category URLs).
  2. **Category pages** — collect product URLs (scroll for lazy load + pagination).
  3. **Product pages** — title, price, images, SKU, availability, HTML description.
  4. **JSON output** — grouped by category with **checkpoint saves** after each category.
- **Concurrency** capped via `p-limit`; **stochastic delays** between actions; **retries** around navigation and extraction helpers.
- **Partial progress** preserved on disk if a phase fails mid-run.
- Representative full-catalog output: **~612 products** across **~63** category groups (exact counts depend on the live site).

### Dagster Pipeline (Stage 2)

- **Assets** (`pipeline/definitions.py`):
  - `raw_products` — reads `scraper/output/products.json`.
  - `transformed_products` — normalizes groups for downstream loaders.
  - `postgres_loaded` — DDL (if needed) + **idempotent upserts** for categories → subcategories → products.
  - `elastic_loaded` — index mapping + **bulk** upsert into Elasticsearch.
- **Safe to re-run**: upserts refresh prices, text, and metadata without duplicating keys.
- **PostgreSQL schema**: `categories` → `subcategories` → `products` with indexes on category and price (`pipeline/assets/load_postgres.py`).
- **Elasticsearch**: English analyzers on `name` / `description`, **keyword** fields for faceting (`category`, `subcategory`, `availability`, `sku`), **float** `price` for range and sort (`pipeline/assets/load_elastic.py`).

### Frontend (Stage 3)

- **Next.js** App Router, server route handlers under `src/app/api/*`.
- **PostgreSQL** for paginated product listing, category filters, and product-by-id (`/api/products`, `/api/categories`).
- **Elasticsearch** for `/api/search` (multi-match, filters, price sort, `from`/`size` pagination).
- **Stripe Checkout Session** for hosted payment (platform fee + Connect destination on the primary checkout route).

### Search Design

- **Query**: `multi_match` on `name` (boosted) and `description` (`frontend/src/app/api/search/route.ts`).
- **Filters**: `term` on `category`; `range` on `price` when `minPrice` / `maxPrice` query params are set.
- **Sort**: relevance (default), `price_asc`, `price_desc`.
- **Pagination**: `from` / `size` (fixed page size 20 in API).
- **UX**: `SearchBar` uses a **debounced** Elasticsearch request and shows a short dropdown of top hits before navigating to `/search` — lightweight typeahead-style suggestions.

### Stripe Connect Flow (Stage 4)

- **Platform**: BombayGrocer Stripe **platform** account (secret key in env).
- **Merchant**: **Custom connected account** (example ID used in dev: `acct_1TS0EMFnQLXDl05x` — replace with your own test connected account).
- **Primary flow**: **Destination charges** via Checkout Session `payment_intent_data`:
  - `application_fee_amount` — platform fee in **cents**, computed server-side.
  - `transfer_data.destination` — connected account receiving the remainder.
- **Dynamic revenue share** (implemented in `frontend/src/lib/stripe.ts`, amounts in **cents**):

  | Order total (USD notion, cents) | Platform | Merchant |
  |----------------------------------|----------|----------|
  | **> $100** (`> 10_000` cents)    | 10%      | 90%      |
  | **$50–$100** (`5_000–10_000`)   | 15%      | 85%      |
  | **< $50** (`< 5_000`)           | 20%      | 80%      |

- An additional **separate charges & transfers** demo exists (`/api/checkout/separate` + verify logic) for comparing fund flows in the admin UI.

---

## Stripe Flow Explanation

1. Customer browses products on BombayGrocer (Next.js).
2. Customer adds items to the cart and clicks **Proceed to Checkout**.
3. The client calls **`POST /api/checkout`** with line items; the server totals the amount in cents.
4. The server computes **`application_fee_amount`** using the tiered percentages above.
5. A **Stripe Checkout Session** is created with:
   - `application_fee_amount` = platform fee (cents).
   - `transfer_data.destination` = connected account ID.
6. The customer completes payment on Stripe’s hosted Checkout page.
7. Stripe, on the **PaymentIntent** with destination data:
   - Charges the customer the full amount (minus Stripe processing fees per Stripe’s pricing).
   - Credits the platform **`application_fee_amount`**.
   - Routes the net balance per Connect rules to the **connected account**.
8. After redirect, **`/api/checkout/verify`** (and the success UI) can record order state and show a **revenue split** breakdown.
9. **`/admin`** aggregates orders, fees, and Connect-related demo actions for evaluators.

---

## Sample Elasticsearch Queries

Use `GET` or Dev Tools against your index (default name **`products`**). For `bool` queries, `filter` is an **array** of clause objects.

### Full-text search

```http
GET /products/_search
Content-Type: application/json

{
  "query": {
    "multi_match": {
      "query": "basmati rice",
      "fields": ["name^2", "description"]
    }
  }
}
```

### Category filter + price sort

```http
GET /products/_search
Content-Type: application/json

{
  "query": {
    "bool": {
      "must": [{ "match_all": {} }],
      "filter": [{ "term": { "category": "Rice" } }]
    }
  },
  "sort": [{ "price": "asc" }]
}
```

### Price range filter

```http
GET /products/_search
Content-Type: application/json

{
  "query": {
    "range": {
      "price": { "gte": 2, "lte": 10 }
    }
  }
}
```

### Combined search + filter + sort

```http
GET /products/_search
Content-Type: application/json

{
  "query": {
    "bool": {
      "must": [
        {
          "multi_match": {
            "query": "chips",
            "fields": ["name", "description"]
          }
        }
      ],
      "filter": [{ "term": { "category": "Snacks" } }]
    }
  },
  "sort": [{ "price": "asc" }]
}
```

---

## Environment Variables

Copy the sample files in each package (`.env`, `scraper/.env`, `pipeline/.env`, `frontend/.env.local`) and **never commit real Stripe secret keys**.

### Root — `docker-compose` (`.env`)

| Variable | Purpose |
|----------|---------|
| `POSTGRES_DB` | Database name (e.g. `afto_commerce`) |
| `POSTGRES_USER` | DB user |
| `POSTGRES_PASSWORD` | DB password |
| `ELASTICSEARCH_URL` | Optional; compose uses service DNS `http://elasticsearch:9200` for containers |

### Scraper — `scraper/.env`

| Variable | Purpose |
|----------|---------|
| `BASE_URL` | Store origin (default `https://bombaygrocers.ca`) |
| `MAX_CONCURRENCY` | Parallel product page cap |
| `OUTPUT_PATH` | Output JSON path (default `output/products.json`) |
| `MIN_REQUEST_DELAY_MS` / `MAX_REQUEST_DELAY_MS` | Rate limiting jitter |
| `NAVIGATION_TIMEOUT_MS` | Playwright navigation timeout |
| `TEST_MODE` | `true` = small subset (first categories / limited products) |

### Pipeline — `pipeline/.env`

| Variable | Purpose |
|----------|---------|
| `POSTGRES_HOST` | `localhost` when Dagster runs on host |
| `POSTGRES_PORT` | Host-mapped port (**5433** with provided compose) |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | DB connection |
| `ELASTICSEARCH_URL` | e.g. `http://localhost:9200` |
| `ELASTIC_INDEX` | Index name (default `products`) |
| `PRODUCTS_JSON_PATH` | Optional path hint; default ingest reads `../scraper/output/products.json` relative to repo layout |

**Python dependencies:** pinned Dagster versions live in `pipeline/requirements.txt`. The bundled `pipeline/venv` (if present) or a fresh venv should also include **`psycopg2-binary`**, **`elasticsearch`**, and **`python-dotenv`** for the assets to import cleanly.

### Frontend — `frontend/.env.local`

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_APP_URL` | Public site URL for Stripe redirects (e.g. `http://localhost:3000`) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe.js / client |
| `STRIPE_SECRET_KEY` | Platform secret (**preferred** for server routes) |
| `STRIPE_PLATFORM_SECRET_KEY` | Optional alias; must match the same platform account as `STRIPE_SECRET_KEY` if both set |
| `STRIPE_CONNECT_ACCOUNT_ID` | Connected account ID for destination charges |
| `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | API routes using `pg` |
| `ELASTICSEARCH_URL` | Search API |
| `ADMIN_SECRET` | Protects or gates admin demo actions (see `src/lib/admin.ts`) |

---

## Docker Setup

```bash
# Start Postgres + Elasticsearch (recommended for local dev with Next on :3000)
docker compose up -d postgres elasticsearch

docker compose ps    # verify health

docker compose down  # stop and remove containers (volumes retained unless removed)
```

The compose file also defines an optional **`dagster`** service bound to port **3000**, which **conflicts** with `next dev`. For day-to-day development, prefer **host-run** `dagster dev -p 3001` as in [Quick Start](#quick-start).

---

## Project Structure

```text
afto-commerce/
├── docker-compose.yml          # Postgres, Elasticsearch, optional Dagster container
├── .env                        # Compose / shared DB credentials
├── README.md
├── scraper/
│   ├── .env
│   ├── package.json
│   ├── output/
│   │   └── products.json       # Generated by npm run scrape
│   └── src/
│       ├── index.js            # 4-phase Playwright pipeline
│       ├── browser.js
│       └── utils.js
├── pipeline/
│   ├── .env
│   ├── requirements.txt
│   ├── definitions.py          # Dagster Definitions + ingest_products job
│   ├── assets/
│   │   ├── read_json.py        # raw_products
│   │   ├── transform.py        # transformed_products
│   │   ├── load_postgres.py    # postgres_loaded
│   │   └── load_elastic.py     # elastic_loaded
│   └── venv/                   # Local Python env (optional; not always in repo)
└── frontend/
    ├── .env.local
    ├── package.json
    ├── next.config.ts
    └── src/
        ├── app/                # App Router pages + api routes
        ├── components/         # UI (SearchBar, cart, etc.)
        └── lib/                # db.ts, elastic.ts, stripe.ts, admin.ts
```

---

## License & attribution

BombayGrocer branding refers to the scraped merchant demo. Stripe, Elasticsearch, Dagster, and Next.js are trademarks of their respective owners.
