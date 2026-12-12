import unittest
from copy import deepcopy
from scripts.import_data import catalog_index, merge_month, validate_catalog


class TopicImportTests(unittest.TestCase):
    def test_same_count_corrections_and_partial_pages(self):
        fields = {"minWords": 1, "maxWords": 20, "instruction": "original"}
        tasks = {key: dict(fields) for key in ("task1", "task2", "task3")}
        tasks["task3"].update(document1="first", document2="second")
        first = {"combination": 100, "combinationNumber": 1, "tasks": tasks}
        second = {**deepcopy(first), "combination": 200, "combinationNumber": 2}
        catalog = lambda sets: {"2026": {"Mars": sets}}
        baseline = catalog_index(catalog([first, second]))
        correction = deepcopy(second)
        correction["tasks"]["task1"]["instruction"] = "corrected"
        correction["tasks"]["task3"].pop("document1")
        merged = merge_month([first, second], [correction])
        self.assertEqual(merged[0], first)
        self.assertEqual(merged[1]["combinationNumber"], 2)
        self.assertEqual(merged[1]["tasks"]["task3"]["document1"], "first")
        self.assertEqual(merged[1]["tasks"]["task1"]["instruction"], "corrected")
        validate_catalog(catalog(merged), baseline)
        self.assertEqual(merge_month(merged, [correction]), merged)
        merged[1]["tasks"]["task2"]["instruction"] = ""
        with self.assertRaisesRegex(ValueError, "Incomplete topic"):
            validate_catalog(catalog(merged), baseline)
