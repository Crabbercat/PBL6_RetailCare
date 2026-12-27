import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import seed


class SeedTest(unittest.TestCase):
    def test_seed_data_loads_with_unique_serial_numbers(self):
        data = seed.load_seed()
        serials = [r["serialNumber"] for r in data["repairs"]]
        self.assertEqual(len(serials), 7)
        self.assertEqual(len(set(serials)), 7)
        for sn in serials:
            self.assertTrue(sn.strip())

    def test_load_seed_rejects_missing_and_duplicate_serial_number(self):
        base = json.loads(seed.SEED_FILE.read_text(encoding="utf-8"))
        base["repairs"][0].pop("serialNumber")
        base["repairs"][2]["serialNumber"] = base["repairs"][1]["serialNumber"]
        with TemporaryDirectory() as tmp:
            bad = Path(tmp) / "seed-data.json"
            bad.write_text(json.dumps(base), encoding="utf-8")
            with patch.object(seed, "SEED_FILE", bad):
                with self.assertRaises(seed.SeedError) as ctx:
                    seed.load_seed()
        joined = "\n".join(ctx.exception.problems)
        self.assertIn("serialNumber", joined)
        self.assertIn("trùng", joined)

    def test_seed_creates_product_unit_and_sends_unit_id_and_serial_number(self):
        data = seed.load_seed()
        data["repairs"] = [data["repairs"][0]]
        config = {"identityDb": "id", "salesDb": "sales", "inventoryDb": "inv", "repairDb": "rep"}
        api_calls = []
        sql_calls = []
        counters = {"user": 100, "customer": 200, "cat": 300, "prod": 400, "var": 500, "unit": 900, "req": 1000, "rep": 7004}

        def fake_api(method, path, token=None, body=None, idempotent=False, allow=()):
            api_calls.append((method, path, body))
            if path.endswith("/auth/register"):
                return 201, {}
            if path.endswith("/auth/login"):
                acc = next(a for a in data["accounts"] if a["username"] == body["username"])
                counters["user"] += 1
                return 200, {"userId": counters["user"], "roleId": acc["roleId"], "accessToken": f"tok-{acc['key']}"}
            if path.endswith("/sales/customers"):
                counters["customer"] += 1
                return 201, {"customerId": counters["customer"]}
            if path.endswith("/catalog/categories"):
                counters["cat"] += 1
                return 201, {"category_id": counters["cat"]}
            if path.endswith("/catalog/products"):
                counters["prod"] += 1
                return 201, {"product_id": counters["prod"]}
            if path.endswith("/catalog/product_variants"):
                counters["var"] += 1
                return 201, {"variant_id": counters["var"]}
            if path.endswith("/repair/service-requests"):
                counters["req"] += 1
                return 201, {"request_id": counters["req"], "items": [{"repair_id": counters["rep"]}]}
            if "/repair/repair-records/" in path and method == "GET":
                return 200, {"status": "RECEIVED"}
            return 200, {}

        def fake_sql(db, stmt):
            sql_calls.append((db, stmt))
            if "INSERT INTO product_units" in stmt:
                counters["unit"] += 1
                return str(counters["unit"])
            return ""

        seed.seed(data, config, fake_api, fake_sql, lambda _msg: None)

        unit_inserts = [stmt for db, stmt in sql_calls if db == "sales" and "INSERT INTO product_units" in stmt]
        self.assertEqual(len(unit_inserts), 1)
        self.assertIn(data["repairs"][0]["serialNumber"], unit_inserts[0])

        req_calls = [body for method, path, body in api_calls if method == "POST" and path.endswith("/repair/service-requests")]
        self.assertEqual(len(req_calls), 1)
        item = req_calls[0]["items"][0]
        self.assertEqual(item["unit_id"], 901)
        self.assertEqual(item["serial_number"], data["repairs"][0]["serialNumber"])

    def test_reset_deletes_sales_units_and_orders_before_customers(self):
        data = seed.load_seed()
        config = {"identityDb": "id", "salesDb": "sales", "inventoryDb": "inv", "repairDb": "rep"}
        sales_stmts = []

        class FakeSql:
            def ids(self, db, query):
                return [42] if db == "sales" else []

            def __call__(self, db, stmt):
                if db == "sales":
                    sales_stmts.append(stmt)
                return "0"

        seed.reset(data, config, FakeSql(), lambda _msg: None)
        self.assertEqual(len(sales_stmts), 1)
        stmt = sales_stmts[0]
        self.assertLess(stmt.index("DELETE FROM warranties"), stmt.index("DELETE FROM product_units"))
        self.assertLess(stmt.index("DELETE FROM product_units"), stmt.index("DELETE FROM order_items"))
        self.assertLess(stmt.index("DELETE FROM order_items"), stmt.index("DELETE FROM orders"))
        self.assertLess(stmt.index("DELETE FROM orders"), stmt.index("DELETE FROM customers"))


if __name__ == "__main__":
    unittest.main()
