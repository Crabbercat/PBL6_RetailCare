package com.example.test_db.controller;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import jakarta.annotation.PostConstruct;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import com.example.test_db.dto.CheckoutRequest;
import com.example.test_db.exception.InvalidRequestException;
import com.example.test_db.security.OwnershipGuard;
import com.example.test_db.service.*;

@RestController
@RequestMapping("/api/directory")
public class DirectoryController {
    private final JdbcTemplate db;
    private final OwnershipGuard guard;
    private final SalesManagementService sales;

    public DirectoryController(JdbcTemplate db, OwnershipGuard guard, SalesManagementService sales) {
        this.db=db;
        this.guard=guard;
        this.sales=sales;
    }

    @PostConstruct
    void initialize() {
        db.execute("""
            CREATE TABLE IF NOT EXISTS directory(
              id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind VARCHAR(12) NOT NULL,
              name VARCHAR(120) NOT NULL, description VARCHAR(500), hours VARCHAR(200),
              active BOOLEAN NOT NULL, code VARCHAR(40) UNIQUE, mode VARCHAR(10),
              amount NUMERIC(15,2), minimum NUMERIC(15,2), quota INT, starts DATE, ends DATE,
              UNIQUE(kind,name))
            """);
        db.execute("""
            CREATE TABLE IF NOT EXISTS coupon_uses(
              order_id INT PRIMARY KEY, code VARCHAR(40) NOT NULL REFERENCES directory(code),
              discount NUMERIC(15,2) NOT NULL)
            """);
        db.execute("CREATE INDEX IF NOT EXISTS coupon_usage ON coupon_uses(code)");
    }

    @PostMapping("/quote")
    public BigDecimal quote(@Valid @RequestBody CheckoutRequest request) {
        return sales.quote(request);
    }

    @GetMapping("/{kind:brands|stores|offers}")
    public List<Map<String,Object>> list(@PathVariable String kind) {
        String filter = kind.equals("offers") ? Promotions.AVAILABLE : "active=true";
        return db.queryForList("SELECT id,name,description,hours,code,mode,amount,minimum,starts,ends,quota, (SELECT count(*) FROM coupon_uses u WHERE u.code=directory.code) AS used FROM directory WHERE kind=? AND "+filter+" ORDER BY name",kind);
    }

    @GetMapping("/manage/{kind:brands|stores|offers}")
    public List<Map<String,Object>> manage(@PathVariable String kind) {
        guard.requireAdmin();
        return db.queryForList("SELECT d.*, (SELECT count(*) FROM coupon_uses u WHERE u.code=d.code) AS used FROM directory d WHERE kind=? ORDER BY id DESC",kind);
    }

    public record Entry(Integer id, @NotBlank @Size(max=120) String name,
        @Size(max=500) String description, @Size(max=200) String hours, boolean active,
        String code, String mode, @Positive @Digits(integer=13,fraction=2) BigDecimal amount,
        @PositiveOrZero @Digits(integer=13,fraction=2) BigDecimal minimum,
        @Positive Integer quota, LocalDate starts, LocalDate ends) {}

    public record Visibility(@NotNull Boolean active) {}

    @PatchMapping("/manage/{kind:brands|stores|offers}/{id}/visibility")
    public void visibility(@PathVariable String kind, @PathVariable int id, @Valid @RequestBody Visibility change) {
        guard.requireAdmin();
        if (db.update("UPDATE directory SET active=? WHERE kind=? AND id=?", change.active(), kind, id) != 1)
            throw new InvalidRequestException("Listing not found");
    }

    @PostMapping("/manage/{kind:brands|stores|offers}")
    @Transactional
    public void save(@PathVariable String kind, @Valid @RequestBody Entry e) {
        guard.requireAdmin();
        boolean offer=kind.equals("offers");
        String code=offer ? Promotions.normalize(e.code()) : null;
        if (offer && (!code.matches("[A-Z0-9_-]{1,40}") || e.amount()==null || e.minimum()==null ||
            e.quota()==null || e.starts()==null || e.ends()==null || e.starts().isAfter(e.ends()) ||
            !("FIXED".equals(e.mode()) || ("PERCENT".equals(e.mode()) && e.amount().compareTo(BigDecimal.valueOf(100))<0))))
            throw new InvalidRequestException("Invalid offer, dates, code or discount");
        if (kind.equals("stores") && (e.description()==null || e.description().isBlank() || e.hours()==null || e.hours().isBlank()))
            throw new InvalidRequestException("Address and hours required");
        if (e.id()==null) {
            db.update("INSERT INTO directory(kind,name,description,hours,active,code,mode,amount,minimum,quota,starts,ends) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                kind,e.name().trim(),e.description(),e.hours(),e.active(),code,e.mode(),e.amount(),e.minimum(),e.quota(),e.starts(),e.ends());
        } else if (db.update("""
            UPDATE directory SET name=?,description=?,hours=?,active=?,mode=?,amount=?,minimum=?,quota=?,starts=?,ends=?
            WHERE id=? AND kind=? AND (code IS NULL OR code=?)
            """,e.name().trim(),e.description(),e.hours(),e.active(),e.mode(),e.amount(),e.minimum(),e.quota(),e.starts(),e.ends(),e.id(),kind,code)!=1)
            throw new InvalidRequestException("Entry not found or coupon code changed");
    }
}
