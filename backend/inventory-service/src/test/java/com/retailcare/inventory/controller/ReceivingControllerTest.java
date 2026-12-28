package com.retailcare.inventory.controller;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;
import static org.assertj.core.api.Assertions.*;
import static com.retailcare.inventory.controller.ReceivingController.Command;

class ReceivingControllerTest {
    @Test void receiptIsBoundedAndReplaySafe() throws Exception {
        var db=new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:receiving;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","sa",""));
        db.execute("CREATE TABLE purchase_orders(purchase_order_id INT PRIMARY KEY,status VARCHAR(30))");
        db.execute("CREATE TABLE purchase_order_items(purchase_order_id INT,variant_id INT,quantity INT,unit_price DECIMAL(15,2))");
        db.execute("CREATE TABLE inventory(inventory_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, warehouse_id INT, variant_id INT, quantity INT,updated_at TIMESTAMP)");
        db.execute("CREATE TABLE inventory_transactions(warehouse_id INT, variant_id INT, quantity INT,type VARCHAR(10),created_by INT,idempotency_key VARCHAR(150) UNIQUE)");
        db.update("INSERT INTO purchase_orders VALUES(7,'DRAFT')");
        db.update("INSERT INTO purchase_order_items VALUES(7,12,3,5000)");
        var stock=new InventoryController();
        ReflectionTestUtils.setField(stock,"jdbcTemplate",db);
        var controller=new ReceivingController(db,stock);
        controller.init();
        db.update("INSERT INTO receiving_history(po_id,actor_id,action,warehouse_id) VALUES(7,3,'CREATE',1)");
        var receipt=new Command("RECEIVE",12,1,2,"invoice-A");
        assertThatThrownBy(()->controller.apply(7,1,1,receipt)).isInstanceOf(ResponseStatusException.class);
        controller.apply(7,3,3,new Command("SUBMIT",null,null,null,null));
        assertThatThrownBy(()->controller.apply(7,3,3,new Command("APPROVE",null,null,null,null)))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("Manager permission");
        controller.apply(7,2,2,new Command("APPROVE",null,null,null,null));
        assertThatThrownBy(()->controller.apply(7,3,3,new Command("RECEIVE",12,2,2,"wrong-warehouse"))).isInstanceOf(ResponseStatusException.class);
        controller.apply(7,3,3,receipt);
        controller.apply(7,3,3,receipt);
        assertThat(controller.details(7).toString()).contains("warehouse_id=1","line_total=15000");
        assertThat(db.queryForObject("SELECT quantity FROM inventory",Integer.class)).isEqualTo(2);
        assertThatThrownBy(()->controller.apply(7,1,1,new Command("RECEIVE",12,1,2,"invoice-B"))).isInstanceOf(ResponseStatusException.class);
        controller.apply(7,1,1,new Command("RECEIVE",12,1,1,"invoice-C"));
        assertThat(db.queryForObject("SELECT status FROM purchase_orders",String.class)).isEqualTo("RECEIVED");
        assertThat(db.queryForObject("SELECT quantity FROM inventory",Integer.class)).isEqualTo(3);
        assertThat(db.queryForObject("SELECT count(*) FROM inventory_transactions",Integer.class)).isEqualTo(2);

        // A rejected order can never be received, so stock stays the same.
        db.update("INSERT INTO purchase_orders VALUES(8,'DRAFT')");
        db.update("INSERT INTO purchase_order_items VALUES(8,12,5,5000)");
        db.update("INSERT INTO receiving_history(po_id,actor_id,action,warehouse_id) VALUES(8,3,'CREATE',1)");
        controller.apply(8,3,3,new Command("SUBMIT",null,null,null,null));
        assertThatThrownBy(()->controller.apply(8,3,3,new Command("REJECT",null,null,null,null)))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("Manager permission");
        controller.apply(8,2,2,new Command("REJECT",null,null,null,null));
        assertThat(db.queryForObject("SELECT status FROM purchase_orders WHERE purchase_order_id=8",String.class)).isEqualTo("REJECTED");
        assertThatThrownBy(()->controller.apply(8,3,3,new Command("RECEIVE",12,1,5,"invoice-D"))).isInstanceOf(ResponseStatusException.class);
        assertThat(db.queryForObject("SELECT quantity FROM inventory",Integer.class)).isEqualTo(3);
    }
}
