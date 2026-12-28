"""Reset and seed the local retailcare stack with the Repair Assistant test data (docs/final/repair-seed-data.json).

    uv run seed.py

Every run first deletes what an earlier run seeded (test accounts, their customers, the test catalog, and every
service request of those customers or made by those accounts, including the ones created while testing), resets the
id counters to the largest id left, then seeds again. So the data, and the ids, always match the Repair seed data and
manual-test-cases.md.

Seeding goes through the API Gateway, so the services validate it as usual. SQL (docker compose exec + psql) is used
only where no API exists: deleting, the STAFF role of the technicians and linking a Sales customer to its account
(docs/chatbot/ADR.md ADR-010, ADR-037). Refuses to run against anything but localhost.
"""

import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
CONFIG_FILE = HERE / "config.json"
SEED_FILE = REPO / "docs" / "final" / "repair-seed-data.json"
TEXT_KEYS = ["apiGatewayUrl", "composeFile", "envFile", "identityDb", "salesDb", "inventoryDb", "repairDb"]
ROLE_IDS = [1, 2, 3, 4]
CUSTOMER_ROLE = 4
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


class SeedError(Exception):
    def __init__(self, message, problems=()):
        super().__init__(message)
        self.problems = list(problems)


# ---------- Config and seed file ----------


def env_name(key):
    """apiGatewayUrl -> SEED_API_GATEWAY_URL (prefixed so it never clashes with docker's own COMPOSE_FILE)."""
    return "SEED_" + re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", key).upper()


def load_config():
    if not CONFIG_FILE.exists():
        raise SeedError(f"không tìm thấy {CONFIG_FILE.name} cạnh seed.py")
    config = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    for key in [*TEXT_KEYS, "httpTimeoutSeconds"]:
        if env_name(key) in os.environ:
            config[key] = os.environ[env_name(key)]
    problems = [f'{CONFIG_FILE.name}: thiếu "{key}"' for key in TEXT_KEYS if not str(config.get(key, "")).strip()]
    try:
        config["httpTimeoutSeconds"] = float(config["httpTimeoutSeconds"])
    except (KeyError, TypeError, ValueError):
        problems.append(f'{CONFIG_FILE.name}: thiếu hoặc sai "httpTimeoutSeconds" (số giây)')
    if problems:
        raise SeedError("cấu hình không hợp lệ", problems)
    host = urllib.parse.urlsplit(config["apiGatewayUrl"]).hostname
    if host not in LOCAL_HOSTS:
        raise SeedError(f"chỉ seed vào stack local, không seed vào {config['apiGatewayUrl']}")
    return config


def text(value):
    return isinstance(value, str) and value.strip() != ""


def load_seed():
    """Repair seed data, with every problem named at once."""
    data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    problems = []

    def need(ok, message):
        if not ok:
            problems.append(message)

    accounts = {a.get("key"): a for a in data.get("accounts", [])}
    need(accounts, "accounts: thiếu")
    for key, account in accounts.items():
        for field in ["key", "label", "username", "email", "password"]:
            need(text(account.get(field)), f"accounts.{key}.{field}: thiếu")
        need(account.get("roleId") in ROLE_IDS, f"accounts.{key}.roleId: phải là 1, 2, 3 hoặc 4")
    need(any(a.get("roleId") != CUSTOMER_ROLE for a in accounts.values()), "accounts: cần ít nhất một kỹ thuật viên (roleId 1–3)")
    customers = {c.get("key"): c for c in data.get("customers", [])}
    for key, customer in customers.items():
        for field in ["fullname", "phone"]:
            need(text(customer.get(field)), f"customers.{key}.{field}: thiếu")
        if customer.get("account") is not None:
            need(accounts.get(customer["account"], {}).get("roleId") == CUSTOMER_ROLE,
                 f"customers.{key}.account: phải là một tài khoản khách hàng (roleId 4) hoặc null")
    catalog = data.get("catalog", {})
    need(text(catalog.get("category", {}).get("name")), "catalog.category.name: thiếu")
    variants = set()
    for product in catalog.get("products", []):
        need(text(product.get("name")), "catalog.products[].name: thiếu")
        for variant in product.get("variants", []):
            need(all(text(variant.get(f)) for f in ["key", "sku", "name"]), f'catalog.products["{product.get("name")}"].variants: cần key, sku, name')
            variants.add(variant.get("key"))
    seen_serials = set()
    for repair in data.get("repairs", []):
        where = f"repairs.{repair.get('key')}"
        need(all(text(repair.get(f)) for f in ["key", "description", "condition", "serialNumber"]),
             f"{where}: cần key, description, condition, serialNumber")
        if text(repair.get("serialNumber")):
            sn = repair["serialNumber"].strip()
            need(sn not in seen_serials, f'{where}.serialNumber: trùng "{sn}"')
            seen_serials.add(sn)
        need(repair.get("customer") in customers, f'{where}.customer: không có khách "{repair.get("customer")}"')
        need(repair.get("variant") in variants, f'{where}.variant: không có biến thể "{repair.get("variant")}"')
        for step in repair.get("steps", []):
            actor = accounts.get(step.get("as"))
            need(actor is not None, f'{where}.steps: không có tài khoản "{step.get("as")}"')
            if "decision" in step:
                need(customers.get(repair.get("customer"), {}).get("account") == step.get("as"),
                     f'{where}.steps: quyết định phải do tài khoản của khách "{repair.get("customer")}" gửi')
            elif actor is not None:
                need(actor.get("roleId") != CUSTOMER_ROLE, f'{where}.steps: "{step.get("as")}" không phải kỹ thuật viên')
    if problems:
        raise SeedError(f"{SEED_FILE.name} không hợp lệ", problems)
    return data


# ---------- API and SQL ----------


class Api:
    """JSON calls through the API Gateway; any status not 2xx is an error naming the call."""

    def __init__(self, base_url, timeout):
        self.base = base_url.rstrip("/")
        self.timeout = timeout

    def __call__(self, method, path, token=None, body=None, idempotent=False, allow=()):
        headers = {"Accept": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if body is not None:
            headers["Content-Type"] = "application/json"
        if idempotent:
            headers["Idempotency-Key"] = str(uuid.uuid4())
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                status, raw = response.status, response.read().decode()
        except urllib.error.HTTPError as error:
            status, raw = error.code, error.read().decode()
        except urllib.error.URLError as error:
            raise SeedError(f"không gọi được {self.base} ({error.reason}): stack retailcare có đang chạy không?") from None
        if not 200 <= status < 300 and status not in allow:
            raise SeedError(f"{method} {path} trả {status}: {raw[:300]}")
        try:
            return status, json.loads(raw) if raw else None
        except json.JSONDecodeError:
            return status, raw  # some errors (e.g. Identity's 409) are plain text


class Sql:
    """Runs statements with psql inside a database container of the stack. Several statements in one call run in a
    single transaction; the output is psql's unaligned rows."""

    def __init__(self, config):
        self.config = config

    def __call__(self, database, statement):
        command = ["docker", "compose", "--env-file", self.config["envFile"], "-f", self.config["composeFile"],
                   "exec", "-T", database, "sh", "-c",
                   'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAq -v ON_ERROR_STOP=1 -c "$0"', statement]
        result = subprocess.run(command, cwd=REPO, capture_output=True, text=True)
        if result.returncode != 0:
            raise SeedError(f"SQL trên {database} lỗi: {result.stderr.strip()}")
        return result.stdout.strip()

    def ids(self, database, query):
        return [int(line) for line in self(database, query).splitlines() if line.strip()]


def literals(values):
    return ", ".join("'" + str(v).replace("'", "''") + "'" for v in values)


def numbers(values):
    return ", ".join(str(int(v)) for v in values)


def reset_counters(tables):
    """Next id of each table = largest id left + 1, so a fresh seed always gets the same ids."""
    return " ".join(
        f"SELECT setval(pg_get_serial_sequence('{table}', '{column}'), COALESCE(MAX({column}), 0) + 1, false) FROM {table};"
        for table, column in tables)


# ---------- Reset ----------


def reset(data, config, sql, log):
    usernames = [a["username"] for a in data["accounts"]]
    emails = [a["email"] for a in data["accounts"]]
    phones = [c["phone"] for c in data["customers"]]
    serials = [r["serialNumber"] for r in data["repairs"]]
    category = data["catalog"]["category"]["name"]
    product_names = [p["name"] for p in data["catalog"]["products"]]
    skus = [v["sku"].lower() for p in data["catalog"]["products"] for v in p["variants"]]

    user_ids = sql.ids(config["identityDb"],
                       f"SELECT user_id FROM users WHERE username IN ({literals(usernames)}) OR email IN ({literals(emails)})")
    customer_ids = sql.ids(config["salesDb"],
                           f"SELECT customer_id FROM customers WHERE phone IN ({literals(phones)})"
                           + (f" OR user_id IN ({numbers(user_ids)})" if user_ids else ""))
    category_ids = sql.ids(config["inventoryDb"], f"SELECT category_id FROM categories WHERE name = {literals([category])}")
    product_ids = sql.ids(config["inventoryDb"],
                          f"SELECT product_id FROM products WHERE name IN ({literals(product_names)})"
                          + (f" OR category_id IN ({numbers(category_ids)})" if category_ids else ""))
    variant_ids = sql.ids(config["inventoryDb"],
                          f"SELECT variant_id FROM product_variants WHERE lower(sku) IN ({literals(skus)})"
                          + (f" OR product_id IN ({numbers(product_ids)})" if product_ids else ""))

    # Repair: every request of a test customer, made by a test account, or for a test device.
    owners = [f"customer_id IN ({numbers(customer_ids)})" if customer_ids else "",
              f"created_by IN ({numbers(user_ids)})" if user_ids else "",
              f"request_id IN (SELECT request_id FROM service_request_items WHERE variant_id IN ({numbers(variant_ids)}))" if variant_ids else ""]
    where = " OR ".join(o for o in owners if o) or "false"
    repairs = "repair_id IN (SELECT r.repair_id FROM repair_records r JOIN service_request_items i ON i.item_id = r.item_id WHERE i.request_id IN (SELECT request_id FROM seeded))"
    removed = sql(config["repairDb"], f"""
        CREATE TEMP TABLE seeded AS SELECT request_id FROM service_requests WHERE {where};
        DELETE FROM repair_history WHERE {repairs};
        DELETE FROM repair_payments WHERE {repairs};
        DELETE FROM repair_records WHERE item_id IN (SELECT item_id FROM service_request_items WHERE request_id IN (SELECT request_id FROM seeded));
        DELETE FROM service_request_items WHERE request_id IN (SELECT request_id FROM seeded);
        DELETE FROM service_requests WHERE request_id IN (SELECT request_id FROM seeded);
        {reset_counters([("service_requests", "request_id"), ("service_request_items", "item_id"), ("repair_records", "repair_id"), ("repair_history", "history_id"), ("repair_payments", "payment_id")])}
        SELECT count(*) FROM seeded;""").splitlines()[-1]
    log(f"đã xoá {removed} yêu cầu sửa chữa cũ")

    unit_conds = [f"serial_number IN ({literals(serials)})" if serials else "",
                  f"customer_id IN ({numbers(customer_ids)})" if customer_ids else ""]
    unit_where = " OR ".join(c for c in unit_conds if c) or "false"
    order_conds = [f"customer_id IN ({numbers(customer_ids)})" if customer_ids else "",
                   f"order_id IN (SELECT oi.order_id FROM order_items oi JOIN product_units pu ON pu.order_item_id = oi.order_item_id WHERE {unit_where})"]
    order_where = " OR ".join(c for c in order_conds if c) or "false"
    sales_statements = [
        f"DELETE FROM warranties WHERE unit_id IN (SELECT unit_id FROM product_units WHERE {unit_where});",
        f"DELETE FROM product_units WHERE {unit_where};",
        f"DELETE FROM order_items WHERE order_id IN (SELECT order_id FROM orders WHERE {order_where});",
        f"DELETE FROM orders WHERE {order_where};",
    ]
    if customer_ids:
        sales_statements.append(f"DELETE FROM customers WHERE customer_id IN ({numbers(customer_ids)});")
    sql(config["salesDb"], " ".join(sales_statements) + reset_counters([
        ("customers", "customer_id"), ("orders", "order_id"), ("order_items", "order_item_id"),
        ("product_units", "unit_id"), ("warranties", "warranty_id")]))
    log(f"đã xoá {len(customer_ids)} khách hàng cũ và thiết bị đã bán liên quan")

    statements = []
    if variant_ids:
        ids = numbers(variant_ids)
        statements += [f"DELETE FROM {table} WHERE variant_id IN ({ids});"
                       for table in ["inventory_reservations", "inventory_transactions", "inventory", "product_prices", "product_variants"]]
    if product_ids:
        statements.append(f"DELETE FROM products WHERE product_id IN ({numbers(product_ids)});")
    if category_ids:
        statements.append(f"DELETE FROM categories WHERE category_id IN ({numbers(category_ids)});")
    sql(config["inventoryDb"], " ".join(statements) + reset_counters(
        [("categories", "category_id"), ("products", "product_id"), ("product_variants", "variant_id")]))
    log(f"đã xoá {len(variant_ids)} biến thể, {len(product_ids)} sản phẩm, {len(category_ids)} danh mục cũ")

    if user_ids:
        sql(config["identityDb"], f"DELETE FROM users WHERE user_id IN ({numbers(user_ids)});")  # tokens, notifications cascade
    sql(config["identityDb"], reset_counters([("users", "user_id")]))
    log(f"đã xoá {len(user_ids)} tài khoản cũ")


# ---------- Seed ----------


def seed(data, config, api, sql, log):
    sessions, ids = {}, {"accounts": {}, "customers": {}, "variants": {}, "repairs": {}}

    def login(account):
        return api("POST", "/api/v1/identity/auth/login", body={"username": account["username"], "password": account["password"]})[1]

    for account in data["accounts"]:
        api("POST", "/api/v1/identity/auth/register",
            body={"username": account["username"], "email": account["email"], "password": account["password"]})
        session = login(account)
        if session["roleId"] != account["roleId"]:
            # Identity has no API to change a role without an admin: set it directly, then sign in again for a new token.
            sql(config["identityDb"], f"UPDATE users SET role_id = {int(account['roleId'])} WHERE user_id = {int(session['userId'])};")
            session = login(account)
        if session["roleId"] != account["roleId"]:
            raise SeedError(f"{account['username']}: role_id vẫn là {session['roleId']}, cần {account['roleId']}")
        sessions[account["key"]] = session
        ids["accounts"][account["key"]] = session["userId"]
        log(f"tài khoản {account['username']}: user_id {session['userId']}, role_id {session['roleId']}")
    staff = next(sessions[a["key"]] for a in data["accounts"] if a["roleId"] != CUSTOMER_ROLE)
    token = staff["accessToken"]

    for customer in data["customers"]:
        row = api("POST", "/api/v1/sales/customers", token=token, body={k: customer.get(k) for k in ["fullname", "phone", "email", "address"]})[1]
        if customer.get("account") is not None:
            # Sales cannot link a customer to an account through its API.
            sql(config["salesDb"], f"UPDATE customers SET user_id = {int(sessions[customer['account']]['userId'])} WHERE customer_id = {int(row['customerId'])};")
        ids["customers"][customer["key"]] = row["customerId"]
        log(f"khách {customer['fullname']}: customer_id {row['customerId']}")

    category = data["catalog"]["category"]
    category_row = api("POST", "/api/v1/catalog/categories", token=token, body={"name": category["name"], "description": category.get("description")})[1]
    for product in data["catalog"]["products"]:
        product_row = api("POST", "/api/v1/catalog/products", token=token, body={
            "category_id": category_row["category_id"], "name": product["name"], "brand": product.get("brand"), "description": product.get("description")})[1]
        for variant in product["variants"]:
            variant_row = api("POST", "/api/v1/catalog/product_variants", token=token,
                              body={"product_id": product_row["product_id"], "sku": variant["sku"], "name": variant["name"]})[1]
            ids["variants"][variant["key"]] = variant_row["variant_id"]
    log(f"catalog: {len(ids['variants'])} biến thể")

    repair_api = "/api/v1/repair"
    for repair in data["repairs"]:
        customer_id = int(ids["customers"][repair["customer"]])
        variant_id = int(ids["variants"][repair["variant"]])
        serial_sql = repair["serialNumber"].replace("'", "''")
        unit_id = int(sql(config["salesDb"], f"""
            WITH o AS (
                INSERT INTO orders (customer_id, created_by, total_amount, warehouse_id, status)
                VALUES ({customer_id}, {int(staff['userId'])}, 0, 1, 'COMPLETED')
                RETURNING order_id
            ), oi AS (
                INSERT INTO order_items (order_id, variant_id, quantity, unit_price, subtotal)
                SELECT order_id, {variant_id}, 1, 0, 0 FROM o
                RETURNING order_item_id
            )
            INSERT INTO product_units (order_item_id, customer_id, serial_number, sold_at, status)
            SELECT order_item_id, {customer_id}, '{serial_sql}', NOW(), 'SOLD' FROM oi
            RETURNING unit_id;""").splitlines()[-1])
        created = api("POST", f"{repair_api}/service-requests", token=token, idempotent=True, body={
            "created_by": staff["userId"], "customer_id": customer_id, "description": repair["description"],
            "items": [{"variant_id": variant_id, "unit_id": unit_id, "serial_number": repair["serialNumber"], "condition": repair["condition"]}]})[1]
        repair_id = created["items"][0]["repair_id"]
        for step in repair["steps"]:
            actor = sessions[step["as"]]

            def write(method, path, body):
                api(method, f"{repair_api}/repair-records/{repair_id}/{path}", token=actor["accessToken"], idempotent=True, body={"repair_id": repair_id, **body})

            if step.get("take"):
                write("PATCH", "status", {"updated_by": actor["userId"], "status": "DIAGNOSING"})
            if step.get("diagnosis"):
                write("PUT", "diagnosis", {"updated_by": actor["userId"], **step["diagnosis"]})
            if step.get("decision"):
                write("POST", "decision", {"customer_id": ids["customers"][repair["customer"]], "decision": step["decision"]})
            if step.get("completion"):
                write("PUT", "completion", {"updated_by": actor["userId"], "repair_result": step["completion"]})
        status = api("GET", f"{repair_api}/repair-records/{repair_id}", token=token)[1]["status"]
        ids["repairs"][repair["key"]] = (created["request_id"], repair_id, status)
        log(f"{repair['key']}: yêu cầu {created['request_id']}, phiếu {repair_id} ({status})")
    return ids


def table(ids):
    lines = ["", "Mã dùng khi test (manual-test-cases.md):", ""]
    for key, (request_id, repair_id, status) in ids["repairs"].items():
        lines.append(f"  {key:<18} phiếu {repair_id:<6} yêu cầu {request_id:<6} {status}")
    return "\n".join(lines)


def main():
    try:
        config, data = load_config(), load_seed()
        api, sql = Api(config["apiGatewayUrl"], config["httpTimeoutSeconds"]), Sql(config)
        def log(line):
            print(f"✔ {line}", flush=True)
        print("Xoá dữ liệu seed cũ…")
        reset(data, config, sql, log)
        print("Seed lại…")
        print(table(seed(data, config, api, sql, log)))
    except SeedError as error:
        lines = [str(error), *(f"  • {p}" for p in error.problems)]
        sys.stderr.write("\033[1;31m✖ " + "\n".join(lines) + "\033[0m\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
