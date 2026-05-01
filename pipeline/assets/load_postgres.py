import os, json, psycopg2
from psycopg2.extras import execute_values
from dagster import asset, get_dagster_logger
from dotenv import load_dotenv
load_dotenv()

def get_conn():
    return psycopg2.connect(
        host=os.getenv("POSTGRES_HOST", "localhost"),
        port=os.getenv("POSTGRES_PORT", 5432),
        dbname=os.getenv("POSTGRES_DB", "afto_commerce"),
        user=os.getenv("POSTGRES_USER", "afto_user"),
        password=os.getenv("POSTGRES_PASSWORD", "afto_pass"),
    )

@asset
def postgres_loaded(transformed_products):
    logger = get_dagster_logger()
    conn = get_conn()
    cur = conn.cursor()

    # Create tables
    cur.execute("""
        CREATE TABLE IF NOT EXISTS categories (
            id SERIAL PRIMARY KEY,
            name VARCHAR(255) UNIQUE NOT NULL,
            created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS subcategories (
            id SERIAL PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            category_id INTEGER REFERENCES categories(id),
            created_at TIMESTAMP DEFAULT NOW(),
            UNIQUE(name, category_id)
        );
        CREATE TABLE IF NOT EXISTS products (
            id VARCHAR(255) PRIMARY KEY,
            name VARCHAR(500) NOT NULL,
            description TEXT,
            price DECIMAL(10,2),
            currency VARCHAR(10) DEFAULT 'CAD',
            images JSONB,
            availability VARCHAR(50),
            sku VARCHAR(255),
            category_id INTEGER REFERENCES categories(id),
            subcategory_id INTEGER REFERENCES subcategories(id),
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
        CREATE INDEX IF NOT EXISTS idx_products_price ON products(price);
    """)
    conn.commit()

    inserted = 0
    updated = 0

    for group in transformed_products:
        cat_name = group.get("category") or "Unknown"
        subcat_name = group.get("subcategory") or ""

        # Upsert category
        cur.execute("""
            INSERT INTO categories (name) VALUES (%s)
            ON CONFLICT (name) DO UPDATE SET name=EXCLUDED.name
            RETURNING id
        """, (cat_name,))
        cat_id = cur.fetchone()[0]

        # Upsert subcategory
        cur.execute("""
            INSERT INTO subcategories (name, category_id) VALUES (%s, %s)
            ON CONFLICT (name, category_id) DO UPDATE SET name=EXCLUDED.name
            RETURNING id
        """, (subcat_name, cat_id))
        subcat_id = cur.fetchone()[0]

        for p in group["products"]:
            cur.execute("""
                INSERT INTO products 
                    (id, name, description, price, currency, images, availability, sku, category_id, subcategory_id, updated_at)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW())
                ON CONFLICT (id) DO UPDATE SET
                    name=EXCLUDED.name,
                    description=EXCLUDED.description,
                    price=EXCLUDED.price,
                    images=EXCLUDED.images,
                    availability=EXCLUDED.availability,
                    updated_at=NOW()
                RETURNING (xmax = 0) AS inserted
            """, (
                p["id"], p["name"], p["description"], p["price"],
                p["currency"], json.dumps(p["images"]), p["availability"],
                p["sku"], cat_id, subcat_id
            ))
            was_inserted = cur.fetchone()[0]
            if was_inserted:
                inserted += 1
            else:
                updated += 1

    conn.commit()
    cur.close()
    conn.close()
    logger.info(f"PostgreSQL done: {inserted} inserted, {updated} updated")
    return {"inserted": inserted, "updated": updated}

