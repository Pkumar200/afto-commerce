from dagster import Definitions, define_asset_job
from assets.read_json import raw_products
from assets.transform import transformed_products
from assets.load_postgres import postgres_loaded
from assets.load_elastic import elastic_loaded

ingest_job = define_asset_job(
    name="ingest_products",
    selection=["raw_products", "transformed_products", "postgres_loaded", "elastic_loaded"]
)

defs = Definitions(
    assets=[raw_products, transformed_products, postgres_loaded, elastic_loaded],
    jobs=[ingest_job],
)

