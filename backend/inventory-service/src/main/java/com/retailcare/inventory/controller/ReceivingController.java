package com.retailcare.inventory.controller;

import com.retailcare.inventory.dto.TransactionRequest;
import jakarta.annotation.PostConstruct;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/receiving")
public class ReceivingController {
    private final JdbcTemplate db;
    private final InventoryController stock;

    public ReceivingController(JdbcTemplate db,InventoryController stock) {
        this.db=db;
        this.stock=stock;
    }

    @PostConstruct
    void init() throws java.sql.SQLException {
        db.execute("""
            CREATE TABLE IF NOT EXISTS receiving_history(
              id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, po_id INT NOT NULL,
              actor_id BIGINT NOT NULL, action VARCHAR(24) NOT NULL, variant_id INT,
              warehouse_id INT, quantity INT, receipt_key VARCHAR(100) UNIQUE,
              created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)
            """);
        try (var connection=db.getDataSource().getConnection()) {
            if (!"PostgreSQL".equals(connection.getMetaData().getDatabaseProductName())) return;
        }
        db.execute("""
            CREATE OR REPLACE FUNCTION freeze_purchase_lines() RETURNS trigger AS $freeze$
            BEGIN
              IF TG_OP <> 'INSERT' AND (SELECT status FROM purchase_orders WHERE purchase_order_id=OLD.purchase_order_id FOR UPDATE) <> 'DRAFT'
                THEN RAISE EXCEPTION 'Submitted purchase order is immutable'; END IF;
              IF TG_OP <> 'DELETE' AND (SELECT status FROM purchase_orders WHERE purchase_order_id=NEW.purchase_order_id FOR UPDATE) <> 'DRAFT'
                THEN RAISE EXCEPTION 'Submitted purchase order is immutable'; END IF;
              IF TG_OP='DELETE' THEN RETURN OLD; END IF;
              RETURN NEW;
            END;
            $freeze$ LANGUAGE plpgsql
            """);
        db.execute("CREATE OR REPLACE TRIGGER freeze_lines BEFORE INSERT OR UPDATE OR DELETE ON purchase_order_items FOR EACH ROW EXECUTE FUNCTION freeze_purchase_lines()");
    }

    @GetMapping("/{id}")
    public Map<String,Object> details(@PathVariable int id) {
        var order=db.queryForMap("SELECT purchase_order_id,status FROM purchase_orders WHERE purchase_order_id=?",id);
        order.put("warehouse_id",plannedWarehouse(id));
        return Map.of("order",order,
                "items",db.queryForList("""
                    SELECT i.variant_id,SUM(i.quantity) AS ordered,SUM(i.quantity*i.unit_price) AS line_total,
                      COALESCE((SELECT SUM(h.quantity) FROM receiving_history h
                      WHERE h.po_id=? AND h.variant_id=i.variant_id),0) AS received
                    FROM purchase_order_items i WHERE i.purchase_order_id=? GROUP BY i.variant_id
                    """,id,id),
                "history",db.queryForList("SELECT * FROM receiving_history WHERE po_id=? ORDER BY id",id));
    }

    public record Command(String action,Integer variantId,Integer warehouseId,Integer quantity,String receiptKey) {}

    @PostMapping("/{id}")
    @Transactional
    public Map<String,Object> apply(@PathVariable int id,@RequestAttribute("inventory.actor") long actor,
                                    @RequestAttribute("inventory.role") long role,
                                    @RequestBody Command cmd) {
        if (role>2 && !Set.of("SUBMIT","RECEIVE").contains(String.valueOf(cmd.action())))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Manager permission is required");
        String status=db.queryForObject("SELECT status FROM purchase_orders WHERE purchase_order_id=? FOR UPDATE",String.class,id);
        String next;
        String key=null;
        boolean receiving="RECEIVE".equals(cmd.action());
        if (receiving) {
            key=cmd.receiptKey();
            if (key==null || key.isBlank() || key.length()>100 || cmd.variantId()==null ||
                    cmd.warehouseId()==null || cmd.quantity()==null || cmd.quantity()<1) throw invalid();
            var previous=db.queryForList("SELECT * FROM receiving_history WHERE receipt_key=?",key);
            if (!previous.isEmpty()) {
                var row=previous.get(0);
                if (Objects.equals(row.get("po_id"),id) && Objects.equals(row.get("variant_id"),cmd.variantId())
                        && Objects.equals(row.get("warehouse_id"),cmd.warehouseId()) && Objects.equals(row.get("quantity"),cmd.quantity()))
                    return details(id);
                throw invalid();
            }
            if (!Set.of("APPROVED","PARTIAL").contains(status)) throw invalid();
            Integer planned=plannedWarehouse(id);
            if (planned!=null && !planned.equals(cmd.warehouseId())) throw invalid();
            long pending=db.queryForObject("""
                SELECT COALESCE(SUM(quantity),0) - (SELECT COALESCE(SUM(quantity),0) FROM receiving_history
                WHERE po_id=? AND variant_id=?) FROM purchase_order_items WHERE purchase_order_id=? AND variant_id=?
                """,Long.class,id,cmd.variantId(),id,cmd.variantId());
            if (pending<cmd.quantity()) throw invalid();
            stock.createTransaction(new TransactionRequest(cmd.warehouseId(),cmd.variantId(),cmd.quantity(),
                    TransactionRequest.TypeEnum.IN).idempotencyKey("receipt:"+id+":"+key));
            next="PARTIAL";
        } else if ("DRAFT".equals(status) && "SUBMIT".equals(cmd.action()) &&
                db.queryForObject("SELECT COUNT(*) FROM purchase_order_items WHERE purchase_order_id=?",Integer.class,id)>0) {
            next="SUBMITTED";
        } else if ("SUBMITTED".equals(status) && "APPROVE".equals(cmd.action())) next="APPROVED";
        else if ("SUBMITTED".equals(status) && "REJECT".equals(cmd.action())) next="REJECTED";
        else throw invalid();
        db.update("INSERT INTO receiving_history(po_id,actor_id,action,variant_id,warehouse_id,quantity,receipt_key) VALUES(?,?,?,?,?,?,?)",
                id,actor,cmd.action(),receiving?cmd.variantId():null,receiving?cmd.warehouseId():null,receiving?cmd.quantity():null,key);
        if (receiving && Boolean.TRUE.equals(db.queryForObject("""
            SELECT (SELECT SUM(quantity) FROM purchase_order_items WHERE purchase_order_id=?) =
                   (SELECT SUM(quantity) FROM receiving_history WHERE po_id=?)
            """,Boolean.class,id,id))) next="RECEIVED";
        db.update("UPDATE purchase_orders SET status=? WHERE purchase_order_id=?",next,id);
        return details(id);
    }

    /** Warehouse chosen when the order was created; null for orders made before that was recorded. */
    private Integer plannedWarehouse(int id) {
        return db.queryForList("SELECT warehouse_id FROM receiving_history WHERE po_id=? AND action='CREATE' ORDER BY id",Integer.class,id)
                .stream().findFirst().orElse(null);
    }

    private ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.CONFLICT,"Invalid purchase order transition, receipt or quantity");
    }
}
