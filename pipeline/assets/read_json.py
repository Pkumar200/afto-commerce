import json, os
from pathlib import Path
from dagster import asset, get_dagster_logger

@asset
def raw_products():
    logger = get_dagster_logger()
    json_path = Path(__file__).parent.parent.parent / "scraper" / "output" / "products.json"
    logger.info(f"Reading products from {json_path}")
    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    total_products = sum(len(g["products"]) for g in data)
    logger.info(f"Found {len(data)} categories, {total_products} total products")
    return data

