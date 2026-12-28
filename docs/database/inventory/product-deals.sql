-- Local catalog campaign. Keep the regular prices in place for automatic expiry.
WITH deals(product_id, prefix, pct) AS (VALUES
  (740, 'iPhone 18 Pro %', 5),
  (761, 'MacBook Air M5 13 inch %', 7),
  (996, 'Samsung Galaxy S26 Ultra %', 10),
  (946, 'Bluetooth Headphones Apple AirPods Pro 2 %', 12),
  (782, 'iPad Air 11 inch M4 %', 8),
  (746, 'Apple Watch Series 12 %', 9),
  (923, 'Over-Ear Bluetooth Headphones Sony WH-1000XM6 %', 15),
  (898, 'Headphones Samsung Galaxy Buds 4 %', 10)
)
INSERT INTO product_prices(variant_id, price, start_at, end_at)
SELECT v.variant_id, round(base.price * (100 - d.pct) / 100), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + interval '7 days'
FROM deals d JOIN product_variants v ON v.product_id=d.product_id AND v.name LIKE d.prefix
JOIN LATERAL (
  SELECT price, end_at FROM product_prices WHERE variant_id=v.variant_id
    AND (start_at IS NULL OR start_at <= CURRENT_TIMESTAMP)
    AND (end_at IS NULL OR end_at > CURRENT_TIMESTAMP)
  ORDER BY start_at DESC NULLS LAST, price_id DESC LIMIT 1
) base ON base.end_at IS NULL AND base.price > 0
WHERE v.status='ACTIVE'
RETURNING variant_id, price, end_at;
