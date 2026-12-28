package com.retailcare.inventory.controller;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/product-deals")
public class ProductDealController {
    private static final ZoneId LOCAL = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate db;

    public ProductDealController(JdbcTemplate db) { this.db = db; }

    public record Deal(int productId, int percent, LocalDate starts, LocalDate ends) {}

    // Include existing timed discounts, but never regular prices or timed increases.
    private static final String DISCOUNTS = """
        SELECT pp.price_id, v.product_id, p.name, pp.start_at, pp.end_at, pp.price, base.price regular
        FROM product_prices pp JOIN product_variants v USING (variant_id)
        JOIN products p ON p.product_id=v.product_id
        JOIN LATERAL (
          SELECT price FROM product_prices b WHERE b.variant_id=pp.variant_id AND b.end_at IS NULL
            AND (b.start_at IS NULL OR b.start_at<=pp.start_at)
          ORDER BY b.start_at DESC NULLS LAST,b.price_id DESC LIMIT 1
        ) base ON base.price>pp.price
        WHERE pp.end_at>CURRENT_TIMESTAMP AND pp.start_at IS NOT NULL
        """;

    @GetMapping
    public List<Map<String,Object>> list() {
        return db.queryForList("WITH deals AS (" + DISCOUNTS + """
            ) SELECT min(price_id) id, product_id, name, start_at, end_at, count(*) variants,
              round(100*(1-price/regular),2) percent, start_at>CURRENT_TIMESTAMP scheduled
            FROM deals GROUP BY product_id,name,start_at,end_at,round(100*(1-price/regular),2)
            ORDER BY start_at DESC, product_id
            """);
    }

    @PostMapping
    @Transactional
    public int create(@RequestBody Deal deal) {
        if (deal.productId() < 1 || deal.percent() < 1 || deal.percent() > 99 ||
                deal.starts() == null || deal.ends() == null || deal.starts().isBefore(LocalDate.now(LOCAL)) ||
                deal.ends().isBefore(deal.starts()) || deal.ends().getYear() > 9999)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid discount or dates");
        var start = deal.starts().atStartOfDay(LOCAL).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
        var end = deal.ends().plusDays(1).atStartOfDay(LOCAL).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
        if (db.queryForList("SELECT product_id FROM products WHERE product_id=? AND status='ACTIVE' FOR UPDATE",
                deal.productId()).isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        int expected = db.queryForObject("SELECT count(*) FROM product_variants WHERE product_id=? AND status='ACTIVE'",
                Integer.class, deal.productId());
        int inserted = db.update("""
            WITH period AS (SELECT greatest(?::timestamp,clock_timestamp() AT TIME ZONE 'UTC') AS s, ?::timestamp AS e)
            INSERT INTO product_prices(variant_id,price,start_at,end_at)
            SELECT v.variant_id,round(b.price*(100-?)/100),t.s,t.e
            FROM product_variants v CROSS JOIN period t JOIN LATERAL (
              SELECT price FROM product_prices WHERE variant_id=v.variant_id AND end_at IS NULL
                AND (start_at IS NULL OR start_at<=t.s)
              ORDER BY start_at DESC NULLS LAST,price_id DESC LIMIT 1
            ) b ON true
            WHERE v.product_id=? AND v.status='ACTIVE' AND t.s<t.e
              AND round(b.price*(100-?)/100) BETWEEN 1 AND b.price-1
              AND NOT EXISTS (SELECT 1 FROM product_prices x WHERE x.variant_id=v.variant_id
                AND (x.start_at IS NULL OR x.start_at<t.e) AND
                (x.end_at>t.s OR (x.end_at IS NULL AND x.start_at>t.s)))
            """, start,end,deal.percent(),deal.productId(),deal.percent());
        if (expected == 0 || inserted != expected)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Overlapping or missing prices");
        return inserted;
    }

    @DeleteMapping("/{id}")
    @Transactional
    public int stop(@PathVariable int id) {
        int changed = db.queryForObject("WITH deals AS (" + DISCOUNTS + """
            ), targets AS (
              SELECT d.price_id FROM deals d JOIN deals a USING(product_id,start_at,end_at)
              WHERE a.price_id=? AND round(100*(1-d.price/d.regular),2)=round(100*(1-a.price/a.regular),2)
            ), cancelled AS (
              DELETE FROM product_prices WHERE price_id IN (SELECT price_id FROM targets)
                AND start_at>=CURRENT_TIMESTAMP RETURNING price_id
            ), stopped AS (
            UPDATE product_prices SET end_at=CURRENT_TIMESTAMP
            WHERE price_id IN (SELECT price_id FROM targets) AND start_at<CURRENT_TIMESTAMP AND end_at>CURRENT_TIMESTAMP
            RETURNING price_id)
            SELECT (SELECT count(*) FROM cancelled)+(SELECT count(*) FROM stopped)
            """,Integer.class,id);
        if (changed == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return changed;
    }
}
