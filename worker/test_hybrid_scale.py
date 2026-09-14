import unittest
import pandas as pd
import numpy as np
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from hybrid_scale import HybridScaleEngine, hybrid_engine


class TestHybridScale(unittest.TestCase):
    def setUp(self):
        np.random.seed(42)
        n = 1000
        dates = pd.date_range("2026-09-01", periods=10).strftime("%Y-%m-%d")
        self.df = pd.DataFrame({
            "date": np.random.choice(dates, n),
            "device": np.random.choice(["Sensor_A", "Sensor_B", "Sensor_C"], n),
            "temp": np.random.uniform(20.0, 35.0, n),
            "vibration": np.random.uniform(0.01, 0.5, n),
        })

    def test_in_memory_aggregation(self):
        engine = HybridScaleEngine(distributed_threshold=5000)
        res_df, metrics = engine.execute_aggregate(
            self.df,
            group_cols=["device"],
            agg_spec={"temp": "mean", "vibration": "max"},
            force_distributed=False,
        )

        self.assertEqual(metrics["execution_mode"], "VECTORIZED_IN_MEMORY")
        self.assertEqual(len(res_df), 3)
        self.assertIn("temp", res_df.columns)
        self.assertIn("vibration", res_df.columns)
        self.assertGreater(metrics["throughput_rows_sec"], 0)

    def test_distributed_multiprocess_aggregation(self):
        engine = HybridScaleEngine(distributed_threshold=500)
        # Threshold 500 will trigger distributed mode on 1000 rows
        res_df, metrics = engine.execute_aggregate(
            self.df,
            group_cols=["date", "device"],
            agg_spec={"temp": "mean"},
            force_distributed=True,
        )

        self.assertIn(metrics["execution_mode"], ["MULTIPROCESS_DISTRIBUTED", "PYSPARK_DISTRIBUTED"])
        self.assertGreater(metrics["chunks_count"], 1)
        self.assertGreater(len(res_df), 0)
        self.assertIn("temp", res_df.columns)
        self.assertEqual(metrics["rows_processed"], 1000)

    def test_global_aggregate_without_group(self):
        res_df, metrics = hybrid_engine.execute_aggregate(
            self.df,
            group_cols=[],
            agg_spec={"temp": "mean", "vibration": "max"},
            force_distributed=False,
        )

        self.assertEqual(len(res_df), 1)
        self.assertAlmostEqual(res_df.loc[0, "temp"], self.df["temp"].mean(), places=2)


if __name__ == "__main__":
    unittest.main()
