package com.example.test_db.service;

import java.math.*;
import java.util.Locale;
import org.springframework.jdbc.core.JdbcTemplate;
import com.example.test_db.exception.InvalidRequestException;

public final class Promotions {
    private Promotions() {}
    public static String normalize(String code) {
        return code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
    }

    public static final String AVAILABLE = """
        active=true AND CURRENT_DATE BETWEEN starts AND ends
        AND (SELECT count(*) FROM coupon_uses u WHERE u.code=directory.code) < quota
        """;

    static BigDecimal discount(JdbcTemplate db, String code, BigDecimal total, boolean lock) {
        if (lock) {
            // Serialize redemptions before counting uses in a fresh READ COMMITTED statement.
            db.queryForList("SELECT id FROM directory WHERE code=? FOR UPDATE", code);
        }
        var discounts = db.query("SELECT mode,amount FROM directory WHERE kind='offers' AND code=? AND minimum<=? AND " + AVAILABLE,
            (rs,n) -> "PERCENT".equals(rs.getString(1))
                ? total.multiply(rs.getBigDecimal(2)).movePointLeft(2).setScale(2,RoundingMode.DOWN)
                : rs.getBigDecimal(2), code,total);
        if (discounts.isEmpty() || discounts.get(0).signum()<=0 || discounts.get(0).compareTo(total)>=0)
            throw new InvalidRequestException("Code unavailable, minimum not met or invalid discount");
        return discounts.get(0);
    }
}
