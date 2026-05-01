from dagster import asset, get_dagster_logger

@asset
def transformed_products(raw_products):
    logger = get_dagster_logger()
    passed, failed = 0, 0
    result = []
    for group in raw_products:
        category = group.get("category", "Unknown")
        subcategory = group.get("subcategory", "")
        cleaned_products = []
        for p in group.get("products", []):
            if not p.get("id") or not p.get("name"):
                failed += 1
                continue
            cleaned = {
                "id": str(p["id"]).strip(),
                "name": str(p.get("name", "")).strip(),
                "description": str(p.get("description", "")).strip(),
                "price": float(p["price"]) if p.get("price") else 0.0,
                "currency": str(p.get("currency", "CAD")).strip(),
                "images": p.get("images", []),
                "availability": str(p.get("availability", "unknown")).strip(),
                "sku": str(p.get("sku", "")).strip(),
                "category": category,
                "subcategory": subcategory,
            }
            cleaned_products.append(cleaned)
            passed += 1
        if cleaned_products:
            result.append({"category": category, "subcategory": subcategory, "products": cleaned_products})
    logger.info(f"Transform done: {passed} passed, {failed} failed")
    return result

