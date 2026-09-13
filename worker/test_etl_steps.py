import unittest
import pandas as pd
import numpy as np
import sys
import os
import tempfile
import json

sys.path.insert(0, os.path.dirname(__file__))

from etl_runner import (
    step_clean,
    step_transform,
    step_filter,
    step_aggregate,
    step_join,
    step_sort,
    step_categorize,
    infer_and_clean_columns,
)


class TestStepClean(unittest.TestCase):

    def test_strip_whitespace(self):
        df = pd.DataFrame({"name": ["  Alice  ", "Bob  ", "  Charlie"]})
        res = step_clean(df, {"stripWhitespace": True})
        self.assertEqual(res.loc[0, "name"], "Alice")
        self.assertEqual(res.loc[1, "name"], "Bob")
        self.assertEqual(res.loc[2, "name"], "Charlie")

    def test_deduplicate(self):
        df = pd.DataFrame({"id": [1, 2, 2, 3]})
        res = step_clean(df, {"deduplicate": True})
        self.assertEqual(len(res), 3)

    def test_handle_missing_drop(self):
        df = pd.DataFrame({"id": [1, None, 3], "value": [10, 20, 30]})
        res = step_clean(df, {"handleMissing": {"strategy": "drop"}})
        self.assertEqual(len(res), 2)

    def test_handle_missing_fill(self):
        df = pd.DataFrame({"id": [1, None, 3], "value": [10, 20, 30]})
        res = step_clean(df, {"handleMissing": {"strategy": "fill", "value": 0}})
        self.assertEqual(res.loc[1, "id"], 0)


class TestStepTransform(unittest.TestCase):

    def test_add_calculated_column(self):
        df = pd.DataFrame({"price": [100, 200], "qty": [2, 3]})
        config = {"calculations": [{"output": "total", "formula": "price * qty"}]}
        res = step_transform(df, config)
        self.assertIn("total", res.columns)
        self.assertEqual(res.loc[0, "total"], 200)
        self.assertEqual(res.loc[1, "total"], 600)

    def test_rename_column(self):
        df = pd.DataFrame({"old_name": [1, 2, 3]})
        config = {"rename": {"old_name": "new_name"}}
        res = step_transform(df, config)
        self.assertIn("new_name", res.columns)
        self.assertNotIn("old_name", res.columns)

    def test_type_cast(self):
        df = pd.DataFrame({"id": ["1", "2", "3"]})
        config = {"cast": [{"column": "id", "type": "int"}]}
        res = step_transform(df, config)
        self.assertEqual(res["id"].dtype, np.int64)


class TestStepFilter(unittest.TestCase):

    def test_filter_equals(self):
        df = pd.DataFrame({"status": ["ACTIVE", "INACTIVE", "ACTIVE"]})
        config = {"conditions": [{"column": "status", "operator": "eq", "value": "ACTIVE"}]}
        res = step_filter(df, config)
        self.assertEqual(len(res), 2)

    def test_filter_greater_than(self):
        df = pd.DataFrame({"amount": [100, 200, 300]})
        config = {"conditions": [{"column": "amount", "operator": "gt", "value": 150}]}
        res = step_filter(df, config)
        self.assertEqual(len(res), 2)

    def test_filter_multiple_conditions_and(self):
        df = pd.DataFrame({"status": ["ACTIVE", "ACTIVE", "INACTIVE"], "amount": [100, 200, 300]})
        config = {
            "conditions": [
                {"column": "status", "operator": "eq", "value": "ACTIVE"},
                {"column": "amount", "operator": "gt", "value": 150}
            ],
            "logic": "AND"
        }
        res = step_filter(df, config)
        self.assertEqual(len(res), 1)


class TestStepAggregate(unittest.TestCase):

    def test_group_by_sum(self):
        df = pd.DataFrame({"category": ["A", "A", "B"], "sales": [100, 200, 300]})
        config = {"groupBy": ["category"], "aggregations": {"sales": "sum"}}
        res = step_aggregate(df, config)
        self.assertEqual(len(res), 2)
        self.assertEqual(res.loc[res["category"] == "A", "sales_sum"].values[0], 300)

    def test_multiple_aggregations(self):
        df = pd.DataFrame({"category": ["A", "A", "B"], "sales": [100, 200, 300]})
        config = {"groupBy": ["category"], "aggregations": {"sales": ["sum", "avg", "count"]}}
        res = step_aggregate(df, config)
        self.assertIn("sales_sum", res.columns)
        self.assertIn("sales_avg", res.columns)
        self.assertIn("sales_count", res.columns)


class TestStepJoin(unittest.TestCase):

    def test_inner_join(self):
        df1 = pd.DataFrame({"id": [1, 2, 3], "name": ["Alice", "Bob", "Charlie"]})
        df2 = pd.DataFrame({"id": [1, 2, 4], "age": [25, 30, 35]})
        config = {
            "joinType": "inner",
            "leftKey": "id",
            "rightKey": "id",
            "rightDf": df2
        }
        res = step_join(df1, config)
        self.assertEqual(len(res), 2)
        self.assertIn("age", res.columns)

    def test_left_join(self):
        df1 = pd.DataFrame({"id": [1, 2, 3], "name": ["Alice", "Bob", "Charlie"]})
        df2 = pd.DataFrame({"id": [1, 2, 4], "age": [25, 30, 35]})
        config = {
            "joinType": "left",
            "leftKey": "id",
            "rightKey": "id",
            "rightDf": df2
        }
        res = step_join(df1, config)
        self.assertEqual(len(res), 3)


class TestStepSort(unittest.TestCase):

    def test_sort_ascending(self):
        df = pd.DataFrame({"amount": [300, 100, 200]})
        config = {"columns": ["amount"], "ascending": True}
        res = step_sort(df, config)
        self.assertEqual(res.loc[0, "amount"], 100)
        self.assertEqual(res.loc[2, "amount"], 300)

    def test_sort_descending(self):
        df = pd.DataFrame({"amount": [100, 300, 200]})
        config = {"columns": ["amount"], "ascending": False}
        res = step_sort(df, config)
        self.assertEqual(res.loc[0, "amount"], 300)


class TestStepCategorize(unittest.TestCase):

    def test_bin_ranges(self):
        df = pd.DataFrame({"age": [15, 25, 35, 45, 55]})
        config = {
            "column": "age",
            "output": "age_group",
            "bins": [0, 20, 40, 60],
            "labels": ["Young", "Adult", "Senior"]
        }
        res = step_categorize(df, config)
        self.assertEqual(res.loc[0, "age_group"], "Young")
        self.assertEqual(res.loc[1, "age_group"], "Adult")

    def test_threshold_based(self):
        df = pd.DataFrame({"score": [45, 75, 95]})
        config = {
            "column": "score",
            "output": "grade",
            "thresholds": [
                {"min": 0, "max": 50, "label": "Fail"},
                {"min": 50, "max": 80, "label": "Pass"},
                {"min": 80, "max": 100, "label": "Excellent"}
            ]
        }
        res = step_categorize(df, config)
        self.assertEqual(res.loc[0, "grade"], "Fail")
        self.assertEqual(res.loc[1, "grade"], "Pass")


class TestInferAndCleanColumns(unittest.TestCase):

    def test_infer_numeric(self):
        df = pd.DataFrame({"value": ["100", "200", "300"]})
        res = infer_and_clean_columns(df)
        self.assertEqual(res["value"].dtype, np.int64)

    def test_infer_date(self):
        df = pd.DataFrame({"date": ["2024-01-01", "2024-01-02", "2024-01-03"]})
        res = infer_and_clean_columns(df)
        self.assertTrue(pd.api.types.is_datetime64_any_dtype(res["date"]))


if __name__ == "__main__":
    unittest.main()
