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
        db.execute("CREATE TABLE purchase_order_items(purchase_order_id INT,variant_id INT,quantity INT)");
        db.execute("CREATE TABLE inventory(inventory_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, warehouse_id INT, variant_id INT, quantity INT,updated_at TIMESTAMP)");
        db.execute("CREATE TABLE inventory_transactions(warehouse_id INT, variant_id INT, quantity INT,type VARCHAR(10),created_by INT,idempotency_key VARCHAR(150) UNIQUE)");
        db.update("INSERT INTO purchase_orders VALUES(7,'DRAFT')");
        db.update("INSERT INTO purchase_order_items VALUES(7,12,3)");
        var stock=new InventoryController();
        ReflectionTestUtils.setField(stock,"jdbcTemplate",db);
        var controller=new ReceivingController(db,stock);
        controller.init();
        var receipt=new Command("RECEIVE",12,1,2,"invoice-A");
        assertThatThrownBy(()->controller.apply(7,1,receipt)).isInstanceOf(ResponseStatusException.class);
        for (var action:new String[]{"SUBMIT","APPROVE"}) controller.apply(7,1,new Command(action,null,null,null,null));
        controller.apply(7,1,receipt);
        controller.apply(7,1,receipt);
        assertThat(db.queryForObject("SELECT quantity FROM inventory",Integer.class)).isEqualTo(2);
        assertThatThrownBy(()->controller.apply(7,1,new Command("RECEIVE",12,1,2,"invoice-B"))).isInstanceOf(ResponseStatusException.class);
        controller.apply(7,1,new Command("RECEIVE",12,1,1,"invoice-C"));
        assertThat(db.queryForObject("SELECT status FROM purchase_orders",String.class)).isEqualTo("RECEIVED");
        assertThat(db.queryForObject("SELECT quantity FROM inventory",Integer.class)).isEqualTo(3);
        assertThat(db.queryForObject("SELECT count(*) FROM inventory_transactions",Integer.class)).isEqualTo(2);
    }
}
