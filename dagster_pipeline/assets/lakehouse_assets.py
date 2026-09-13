import os
import duckdb
from dagster import asset, AssetIn, Output
from minio import Minio

# Helper to resolve MinIO host for Python environment (Docker vs Local)
MINIO_ENDPOINT = os.getenv("MINIO_ENDPOINT", "localhost")
MINIO_PORT = os.getenv("MINIO_PORT", "9000")
MINIO_HOST_PORT = f"{MINIO_ENDPOINT}:{MINIO_PORT}"
MINIO_ACCESS_KEY = os.getenv("MINIO_ACCESS_KEY", "minioadmin")
MINIO_SECRET_KEY = os.getenv("MINIO_SECRET_KEY", "minioadmin")
MINIO_USE_SSL = os.getenv("MINIO_USE_SSL", "false").lower() == "true"

BRONZE_BUCKET = os.getenv("MINIO_BUCKET_BRONZE", "gaungnusa-bronze")
SILVER_BUCKET = os.getenv("MINIO_BUCKET_SILVER", "gaungnusa-silver")
GOLD_BUCKET = os.getenv("MINIO_BUCKET_GOLD", "gaungnusa-gold")

def get_minio_client() -> Minio:
    return Minio(
        MINIO_HOST_PORT,
        access_key=MINIO_ACCESS_KEY,
        secret_key=MINIO_SECRET_KEY,
        secure=MINIO_USE_SSL,
    )

def get_duckdb_s3_connection() -> duckdb.DuckDBPyConnection:
    conn = duckdb.connect(":memory:")
    conn.execute("INSTALL aws; LOAD aws;")
    secret_sql = f"""
    CREATE SECRET IF NOT EXISTS minio_secret (
        TYPE S3,
        KEY_ID '{MINIO_ACCESS_KEY}',
        SECRET '{MINIO_SECRET_KEY}',
        ENDPOINT '{MINIO_HOST_PORT}',
        URL_STYLE 'path',
        USE_SSL {str(MINIO_USE_SSL).lower()}
    );
    """
    conn.execute(secret_sql)
    return conn


@asset(
    description="Bronze Layer: Ingest Raw Orders & Write Parquet directly to MinIO S3 via DuckDB"
)
def bronze_raw_orders() -> Output[str]:
    # Ensure bucket exists
    minio_client = get_minio_client()
    if not minio_client.bucket_exists(BRONZE_BUCKET):
        minio_client.make_bucket(BRONZE_BUCKET)

    conn = get_duckdb_s3_connection()

    s3_path = f"s3://{BRONZE_BUCKET}/orders/raw_orders.parquet"

    # Direct DuckDB generation & S3 export (Native & fast)
    raw_query = f"""
    COPY (
        SELECT * FROM (VALUES
            (1001, 'CST_01', 'Jawa Barat', 150000.0, 'COMPLETED', TIMESTAMP '2026-07-20 10:30:00'),
            (1002, 'CST_02', 'DKI Jakarta', 275000.0, 'COMPLETED', TIMESTAMP '2026-07-20 11:15:00'),
            (1003, 'CST_03', 'Jawa Timur', 89000.0, 'CANCELLED', TIMESTAMP '2026-07-21 09:00:00'),
            (1004, 'CST_04', 'Bali', 420000.0, 'COMPLETED', TIMESTAMP '2026-07-21 14:45:00'),
            (1005, 'CST_05', 'Jawa Barat', 310000.0, 'COMPLETED', TIMESTAMP '2026-07-22 08:20:00'),
            (1006, 'CST_06', 'Sumatera Utara', 195000.0, 'PENDING', TIMESTAMP '2026-07-22 16:10:00'),
            (1007, 'CST_07', 'DKI Jakarta', 550000.0, 'COMPLETED', TIMESTAMP '2026-07-23 09:30:00')
        ) AS t(order_id, customer_id, region, amount, status, created_at)
    ) TO '{s3_path}' (FORMAT PARQUET, COMPRESSION 'SNAPPY');
    """

    conn.execute(raw_query)
    count_res = conn.execute(f"SELECT COUNT(*) FROM '{s3_path}'").fetchone()
    records_count = count_res[0] if count_res else 0
    conn.close()

    return Output(s3_path, metadata={"records_count": records_count, "s3_uri": s3_path})


@asset(
    description="Silver Layer: Read Bronze Parquet from MinIO with DuckDB, Clean Data & Write Back to Silver Bucket",
    ins={"bronze_raw_orders": AssetIn()}
)
def silver_cleaned_orders(bronze_raw_orders: str) -> Output[str]:
    conn = get_duckdb_s3_connection()

    s3_silver_path = f"s3://{SILVER_BUCKET}/orders/cleaned_orders.parquet"

    # DuckDB transformation query directly reading from Bronze S3 path and copying to Silver S3 path
    transform_query = f"""
    COPY (
        SELECT 
            CAST(order_id AS BIGINT) as order_id,
            customer_id,
            TRIM(region) as region,
            CAST(amount AS DOUBLE) as amount,
            UPPER(status) as status,
            CAST(created_at AS TIMESTAMP) as order_timestamp,
            CAST(created_at AS DATE) as order_date
        FROM '{bronze_raw_orders}'
        WHERE status = 'COMPLETED' AND amount > 0
    ) TO '{s3_silver_path}' (FORMAT PARQUET, COMPRESSION 'SNAPPY');
    """

    conn.execute(transform_query)

    # Verify count via DuckDB
    count_res = conn.execute(f"SELECT COUNT(*) FROM '{s3_silver_path}'").fetchone()
    records_count = count_res[0] if count_res else 0
    conn.close()

    return Output(s3_silver_path, metadata={"cleaned_records": records_count, "s3_uri": s3_silver_path})


@asset(
    description="Gold Layer: Compute Sales Analytics Aggregation via DuckDB and Store in Gold MinIO Bucket",
    ins={"silver_cleaned_orders": AssetIn()}
)
def gold_daily_sales_analytics(silver_cleaned_orders: str) -> Output[str]:
    conn = get_duckdb_s3_connection()

    s3_gold_path = f"s3://{GOLD_BUCKET}/analytics/daily_sales_summary.parquet"

    # DuckDB aggregation query
    analytics_query = f"""
    COPY (
        SELECT 
            order_date,
            region,
            COUNT(order_id) as total_orders,
            ROUND(SUM(amount), 2) as total_revenue,
            ROUND(AVG(amount), 2) as avg_order_value
        FROM '{silver_cleaned_orders}'
        GROUP BY order_date, region
        ORDER BY order_date DESC, total_revenue DESC
    ) TO '{s3_gold_path}' (FORMAT PARQUET, COMPRESSION 'SNAPPY');
    """

    conn.execute(analytics_query)

    summary_rows = conn.execute(f"SELECT COUNT(*) FROM '{s3_gold_path}'").fetchone()[0]
    conn.close()

    return Output(
        s3_gold_path,
        metadata={
            "summary_rows": summary_rows,
            "s3_uri": s3_gold_path,
        }
    )
