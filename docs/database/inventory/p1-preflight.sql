-- Read-only checks before upgrading an existing PostgreSQL inventory database.
-- Both queries should return no rows. Reconcile duplicates before starting
-- the service; do not silently delete balances or reuse product identifiers.
SELECT warehouse_id, variant_id, count(*) AS duplicate_count
FROM inventory
WHERE warehouse_id IS NOT NULL AND variant_id IS NOT NULL
GROUP BY warehouse_id, variant_id HAVING count(*) > 1;

SELECT lower(trim(sku)) AS normalized_sku, array_agg(variant_id) AS variant_ids
FROM product_variants
WHERE trim(sku) <> ''
GROUP BY lower(trim(sku)) HAVING count(*) > 1;
