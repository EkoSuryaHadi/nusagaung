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

    def test_field_mappings_and_safe_cast(self):
        df = pd.DataFrame({
            "raw_id": ["101", "102", "103"],
            "raw_price": ["Rp 15.000,50", "25.000,00", "$ 10.50"],
            "is_valid": ["ya", "tidak", "1"],
            "date_str": ["2026-09-13", "2026-09-14", "2026-09-15"],
        })
        config = {
            "fieldMappings": [
                {"sourceCol": "raw_id", "targetCol": "id", "castType": "INTEGER"},
                {"sourceCol": "raw_price", "targetCol": "price", "castType": "FLOAT"},
                {"sourceCol": "is_valid", "targetCol": "active", "castType": "BOOLEAN"},
                {"sourceCol": "date_str", "targetCol": "trans_date", "castType": "DATE"},
            ]
        }
        res = step_transform(df, config)
        self.assertIn("id", res.columns)
        self.assertIn("price", res.columns)
        self.assertIn("active", res.columns)
        self.assertIn("trans_date", res.columns)
        self.assertEqual(res.loc[0, "id"], 101)
        self.assertEqual(res.loc[0, "active"], True)
        self.assertEqual(res.loc[1, "active"], False)
        self.assertAlmostEqual(res.loc[0, "price"], 15000.50)

    def test_string_transforms(self):
        df = pd.DataFrame({
            "code": ["  id-1001  ", "  id-1002  "],
            "city": ["jakarta", "surabaya"],
            "notes": ["ORDER#123", "INVOICE#456"],
        })
        config = {
            "stringTransforms": [
                {"col": "code", "op": "TRIM"},
                {"col": "city", "op": "UPPERCASE"},
                {"col": "notes", "op": "REGEX_REPLACE", "pattern": r"\D", "replaceWith": ""},
            ]
        }
        res = step_transform(df, config)
        self.assertEqual(res.loc[0, "code"], "id-1001")
        self.assertEqual(res.loc[0, "city"], "JAKARTA")
        self.assertEqual(res.loc[1, "city"], "SURABAYA")
        self.assertEqual(res.loc[0, "notes"], "123")
        self.assertEqual(res.loc[1, "notes"], "456")

    def test_coalesce_null_handling(self):
        df = pd.DataFrame({
            "status": ["DONE", None, ""],
            "score": [95.0, None, 80.0],
        })
        config = {
            "coalesceRules": [
                {"col": "status", "defaultValue": "PENDING"},
                {"col": "score", "defaultValue": "0"},
            ]
        }
        res = step_transform(df, config)
        self.assertEqual(res.loc[0, "status"], "DONE")
        self.assertEqual(res.loc[1, "status"], "PENDING")
        self.assertEqual(res.loc[2, "status"], "PENDING")
        self.assertEqual(res.loc[1, "score"], 0)

    def test_calculated_columns_multiline(self):
        df = pd.DataFrame({
            "price": [1000, 2000],
            "qty": [3, 5],
            "discount": [100, 200],
        })
        config = {
            "calculatedColumns": "gross = price * qty\nnet = (price * qty) - discount"
        }
        res = step_transform(df, config)
        self.assertIn("gross", res.columns)
        self.assertIn("net", res.columns)
        self.assertEqual(res.loc[0, "gross"], 3000)
        self.assertEqual(res.loc[0, "net"], 2900)
        self.assertEqual(res.loc[1, "gross"], 10000)
        self.assertEqual(res.loc[1, "net"], 9800)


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

    def test_multi_key_join(self):
        df1 = pd.DataFrame({
            "dept_id": [10, 10, 20],
            "role": ["DEV", "QA", "DEV"],
            "salary": [1000, 800, 1200]
        })
        df2 = pd.DataFrame({
            "dept_id": [10, 10, 30],
            "role": ["DEV", "PM", "DEV"],
            "bonus": [200, 300, 400]
        })
        config = {
            "joinType": "inner",
            "leftKeys": ["dept_id", "role"],
            "rightKeys": ["dept_id", "role"],
            "rightDf": df2
        }
        res = step_join(df1, config)
        self.assertEqual(len(res), 1)
        self.assertEqual(res.loc[0, "salary"], 1000)
        self.assertEqual(res.loc[0, "bonus"], 200)

    def test_left_anti_join(self):
        df_orders = pd.DataFrame({
            "order_id": [1, 2, 3, 4],
            "amount": [100, 200, 300, 400]
        })
        df_paid = pd.DataFrame({
            "order_id": [1, 3],
            "paid_at": ["2026-09-01", "2026-09-02"]
        })
        config = {
            "joinType": "LEFT_ANTI",
            "leftKey": "order_id",
            "rightKey": "order_id",
            "rightDf": df_paid
        }
        res = step_join(df_orders, config)
        # Orders 2 and 4 are unpaid (anti-join match)
        self.assertEqual(len(res), 2)
        self.assertListEqual(list(res["order_id"]), [2, 4])

    def test_fuzzy_match_join(self):
        df_vendors = pd.DataFrame({
            "vendor_name": ["PT Telkom Indonesia", "Bank Mandiri Persero", "Gojek Tokopedia Tbk"],
            "spend": [5000, 3000, 8000]
        })
        df_master = pd.DataFrame({
            "official_name": ["Telkom Indonesia", "Bank Mandiri", "Gojek Tokopedia", "Indosat"],
            "category": ["Telco", "Banking", "Tech", "Telco"]
        })
        config = {
            "joinType": "inner",
            "leftKey": "vendor_name",
            "rightKey": "official_name",
            "rightDf": df_master,
            "fuzzy": True,
            "fuzzyThreshold": 0.7
        }
        res = step_join(df_vendors, config)
        self.assertEqual(len(res), 3)
        self.assertIn("_fuzzy_score", res.columns)
        self.assertIn("category", res.columns)
        # Telkom matched Telco, Mandiri matched Banking
        self.assertEqual(res.loc[0, "category"], "Telco")
        self.assertEqual(res.loc[1, "category"], "Banking")
        self.assertEqual(res.loc[2, "category"], "Tech")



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
