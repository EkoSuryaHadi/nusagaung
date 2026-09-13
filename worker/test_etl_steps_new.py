import unittest
import pandas as pd
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from etl_steps_new import step_pivot, step_unpivot, step_window, step_merge


class TestStepPivot(unittest.TestCase):

    def test_basic_pivot(self):
        df = pd.DataFrame({
            "category": ["A", "A", "B", "B"],
            "month": ["Jan", "Feb", "Jan", "Feb"],
            "sales": [100, 150, 200, 250]
        })
        config = {
            "index": "category",
            "columns": "month",
            "values": "sales",
            "aggfunc": "sum"
        }
        result = step_pivot(df, config)
        self.assertEqual(len(result), 2)
        self.assertIn("category", result.columns)


class TestStepUnpivot(unittest.TestCase):

    def test_basic_unpivot(self):
        df = pd.DataFrame({
            "id": [1, 2],
            "Jan": [100, 200],
            "Feb": [150, 250]
        })
        config = {
            "id_vars": ["id"],
            "var_name": "month",
            "value_name": "sales"
        }
        result = step_unpivot(df, config)
        self.assertEqual(len(result), 4)
        self.assertIn("month", result.columns)
        self.assertIn("sales", result.columns)


class TestStepWindow(unittest.TestCase):

    def test_row_number(self):
        df = pd.DataFrame({
            "dept": ["HR", "HR", "IT", "IT"],
            "salary": [5000, 6000, 7000, 8000]
        })
        config = {
            "partition_by": ["dept"],
            "order_by": ["salary"],
            "operations": [{"type": "row_number", "output": "rank"}]
        }
        result = step_window(df, config)
        self.assertIn("rank", result.columns)
        self.assertEqual(result.loc[result["dept"] == "HR", "rank"].tolist(), [1, 2])

    def test_lag(self):
        df = pd.DataFrame({
            "date": ["2024-01-01", "2024-01-02", "2024-01-03"],
            "sales": [100, 150, 200]
        })
        config = {
            "order_by": ["date"],
            "operations": [{"type": "lag", "column": "sales", "output": "prev_sales", "offset": 1}]
        }
        result = step_window(df, config)
        self.assertIn("prev_sales", result.columns)
        self.assertEqual(result.loc[1, "prev_sales"], 100)


class TestStepMerge(unittest.TestCase):

    def test_merge_config_validation(self):
        df = pd.DataFrame({"id": [1, 2], "value": [100, 200]})
        # Missing target_table - should return df unchanged
        result = step_merge(df, {"key_columns": ["id"]})
        self.assertEqual(len(result), 2)


if __name__ == "__main__":
    unittest.main()
