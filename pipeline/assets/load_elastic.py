import os
from elasticsearch import Elasticsearch
from elasticsearch.helpers import bulk
from dagster import asset, get_dagster_logger
from dotenv import load_dotenv
load_dotenv()

@asset
def elastic_loaded(transformed_products):
    logger = get_dagster_logger()
    es = Elasticsearch(os.getenv("ELASTICSEARCH_URL", "http://localhost:9200"))
    index = os.getenv("ELASTIC_INDEX", "products")

    # Create index with mapping if not exists
    if not es.indices.exists(index=index):
        es.indices.create(index=index, body={
            "mappings": {
                "properties": {
                    "id":           {"type": "keyword"},
                    "name":         {"type": "text", "analyzer": "english"},
                    "description":  {"type": "text", "analyzer": "english"},
                    "category":     {"type": "keyword"},
                    "subcategory":  {"type": "keyword"},
                    "price":        {"type": "float"},
                    "currency":     {"type": "keyword"},
                    "availability": {"type": "keyword"},
                    "sku":          {"type": "keyword"},
                    "images":       {"type": "keyword"}
                }
            }
        })
        logger.info(f"Created Elasticsearch index: {index}")

    # Prepare bulk actions
    actions = []
    for group in transformed_products:
        for p in group["products"]:
            actions.append({
                "_index": index,
                "_id": p["id"],
                "_source": {
                    "id":           p["id"],
                    "name":         p["name"],
                    "description":  p["description"],
                    "category":     p["category"],
                    "subcategory":  p["subcategory"],
                    "price":        p["price"],
                    "currency":     p["currency"],
                    "availability": p["availability"],
                    "sku":          p["sku"],
                    "images":       p["images"],
                }
            })

    success, failed = bulk(es, actions, raise_on_error=False)
    logger.info(f"Elasticsearch done: {success} indexed, {failed} failed")
    return {"indexed": success, "failed": len(failed) if isinstance(failed, list) else failed}

