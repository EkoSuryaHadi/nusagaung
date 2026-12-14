"""
worker/hybrid_scale.py — Distributed Compute & PySpark Hybrid Scale Engine for GaungNusa.

Handles dual-speed data processing:
- Small to Medium (< 100K rows): Vectorized in-memory DuckDB / Pandas.
- Large Scale (>= 100K rows or distributed=True): PySpark / Multi-Process Chunking
  for memory-safe batch execution without Out-Of-Memory (OOM) risk.
"""

import os
import sys
import time
import math
import logging
from typing import Dict, Any, List, Optional, Tuple
import pandas as pd
import numpy as np
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

logger = logging.getLogger("gaung.hybrid_scale")
if not logger.handlers:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("[HYBRID-SCALE] %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)

# Row threshold to switch to distributed chunking
LARGE_SCALE_THRESHOLD = 100_000


def _worker_chunk_aggregate(
    chunk_dict: dict,
    group_cols: List[str],
    agg_spec: Dict[str, str]
) -> dict:
    """Helper executed by multi-process worker for distributed chunk aggregation."""
    chunk_df = pd.DataFrame(chunk_dict)
    
    # Clean group cols that exist
    valid_groups = [c for c in group_cols if c in chunk_df.columns]
    valid_aggs = {c: fn for c, fn in agg_spec.items() if c in chunk_df.columns}
    
    if not valid_groups or not valid_aggs:
        return chunk_df.to_dict(orient="list")
    
    grouped = chunk_df.groupby(valid_groups, as_index=False).agg(valid_aggs)
    return grouped.to_dict(orient="list")


class HybridScaleEngine:
    def __init__(self, distributed_threshold: int = LARGE_SCALE_THRESHOLD):
        self.threshold = distributed_threshold
        self._spark_available = self._detect_spark()

    def _detect_spark(self) -> bool:
        """Check if PySpark is installed and available in current Python environment."""
        try:
            import pyspark  # noqa: F401
            from pyspark.sql import SparkSession  # noqa: F401
            return True
        except ImportError:
            return False

    def get_spark_session(self):
        """Create or get a lightweight local PySpark session."""
        if not self._spark_available:
            return None
        try:
            from pyspark.sql import SparkSession
            spark = (
                SparkSession.builder
                .appName("GaungNusa-HybridScale")
                .master("local[*]")
                .config("spark.driver.memory", "2g")
                .config("spark.sql.shuffle.partitions", "4")
                .getOrCreate()
            )
            return spark
        except Exception as e:
            logger.warning(f"Failed to initialize PySpark session, falling back to multiprocessing: {e}")
            return None

    def execute_aggregate(
        self,
        df: pd.DataFrame,
        group_cols: List[str],
        agg_spec: Dict[str, str],
        force_distributed: bool = False
    ) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        """
        Execute high-performance aggregation across either:
        1. In-memory vectorized pandas
        2. Distributed PySpark (if installed and requested)
        3. Distributed multi-process chunked executor
        """
        start_time = time.perf_counter()
        total_rows = len(df)
        is_large = total_rows >= self.threshold or force_distributed

        logger.info(f"Received dataset with {total_rows} rows. Scale mode: {'DISTRIBUTED' if is_large else 'IN_MEMORY'}")

        # Mode 1: Vectorized In-Memory (for standard size)
        if not is_large:
            res_df = self._in_memory_aggregate(df, group_cols, agg_spec)
            duration = max(0.001, time.perf_counter() - start_time)
            metrics = {
                "execution_mode": "VECTORIZED_IN_MEMORY",
                "rows_processed": total_rows,
                "output_rows": len(res_df),
                "chunks_count": 1,
                "duration_ms": round(duration * 1000, 2),
                "throughput_rows_sec": round(total_rows / duration, 1),
                "memory_mb": round(df.memory_usage(deep=True).sum() / (1024 * 1024), 2),
            }
            return res_df, metrics

        # Mode 2: PySpark Distributed (if installed)
        spark = self.get_spark_session()
        if spark is not None:
            try:
                res_df = self._pyspark_aggregate(spark, df, group_cols, agg_spec)
                duration = max(0.001, time.perf_counter() - start_time)
                metrics = {
                    "execution_mode": "PYSPARK_DISTRIBUTED",
                    "rows_processed": total_rows,
                    "output_rows": len(res_df),
                    "chunks_count": 4,
                    "duration_ms": round(duration * 1000, 2),
                    "throughput_rows_sec": round(total_rows / duration, 1),
                    "memory_mb": round(df.memory_usage(deep=True).sum() / (1024 * 1024), 2),
                }
                return res_df, metrics
            except Exception as e:
                logger.warning(f"PySpark computation failed: {e}. Falling back to multiprocessing chunker.")

        # Mode 3: Multi-Process Distributed Chunking (Native Zero-Dependency Fallback)
        res_df, num_chunks = self._multiprocess_chunk_aggregate(df, group_cols, agg_spec)
        duration = max(0.001, time.perf_counter() - start_time)
        metrics = {
            "execution_mode": "MULTIPROCESS_DISTRIBUTED",
            "rows_processed": total_rows,
            "output_rows": len(res_df),
            "chunks_count": num_chunks,
            "duration_ms": round(duration * 1000, 2),
            "throughput_rows_sec": round(total_rows / duration, 1),
            "memory_mb": round(df.memory_usage(deep=True).sum() / (1024 * 1024), 2),
        }
        return res_df, metrics

    def _in_memory_aggregate(
        self,
        df: pd.DataFrame,
        group_cols: List[str],
        agg_spec: Dict[str, str]
    ) -> pd.DataFrame:
        valid_groups = [c for c in group_cols if c in df.columns]
        valid_aggs = {c: fn for c, fn in agg_spec.items() if c in df.columns}
        if not valid_groups:
            # Global aggregate
            return df.agg(valid_aggs).to_frame().T
        return df.groupby(valid_groups, as_index=False).agg(valid_aggs)

    def _pyspark_aggregate(
        self,
        spark,
        df: pd.DataFrame,
        group_cols: List[str],
        agg_spec: Dict[str, str]
    ) -> pd.DataFrame:
        from pyspark.sql import functions as F
        
        # Convert pandas to spark
        sdf = spark.createDataFrame(df)
        
        agg_exprs = []
        for col, fn in agg_spec.items():
            fn_lower = fn.lower()
            if fn_lower in ("sum", "total"):
                agg_exprs.append(F.sum(col).alias(col))
            elif fn_lower in ("avg", "mean"):
                agg_exprs.append(F.avg(col).alias(col))
            elif fn_lower == "min":
                agg_exprs.append(F.min(col).alias(col))
            elif fn_lower == "max":
                agg_exprs.append(F.max(col).alias(col))
            elif fn_lower in ("count", "n"):
                agg_exprs.append(F.count(col).alias(col))
            else:
                agg_exprs.append(F.first(col).alias(col))

        valid_groups = [c for c in group_cols if c in df.columns]
        if valid_groups:
            grouped_sdf = sdf.groupBy(*valid_groups).agg(*agg_exprs)
        else:
            grouped_sdf = sdf.agg(*agg_exprs)
            
        return grouped_sdf.toPandas()

    def _multiprocess_chunk_aggregate(
        self,
        df: pd.DataFrame,
        group_cols: List[str],
        agg_spec: Dict[str, str]
    ) -> Tuple[pd.DataFrame, int]:
        """Splits large dataframe into partitioned chunks and combines in parallel."""
        cpu_count = min(4, max(1, (os.cpu_count() or 2)))
        num_chunks = max(2, cpu_count)
        chunk_size = math.ceil(len(df) / num_chunks)
        
        chunks = [df.iloc[i : i + chunk_size] for i in range(0, len(df), chunk_size)]

        def _process_chunk(chunk: pd.DataFrame) -> pd.DataFrame:
            valid_groups = [c for c in group_cols if c in chunk.columns]
            valid_aggs = {c: fn for c, fn in agg_spec.items() if c in chunk.columns}
            if valid_groups:
                return chunk.groupby(valid_groups, as_index=False).agg(valid_aggs)
            return chunk.agg(valid_aggs).to_frame().T

        # Parallel execution across worker threads (safe on Windows & Linux, releases GIL in Pandas C-ops)
        if len(chunks) > 1 and cpu_count > 1:
            with ThreadPoolExecutor(max_workers=min(cpu_count, len(chunks))) as executor:
                partial_dfs = list(executor.map(_process_chunk, chunks))
        else:
            partial_dfs = [_process_chunk(chunk) for chunk in chunks]
            
        # Global reduce
        combined = pd.concat(partial_dfs, ignore_index=True)
        valid_groups = [c for c in group_cols if c in combined.columns]
        valid_aggs = {c: fn for c, fn in agg_spec.items() if c in combined.columns}
        
        if valid_groups:
            final_df = combined.groupby(valid_groups, as_index=False).agg(valid_aggs)
        else:
            final_df = combined.agg(valid_aggs).to_frame().T
            
        return final_df, len(chunks)


# Global singleton instance
hybrid_engine = HybridScaleEngine()
