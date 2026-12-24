package com.example.test_db.controller;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import com.example.test_db.security.OwnershipGuard;
import com.example.test_db.controller.DirectoryController.Entry;

class DirectoryControllerTest {
    @Test void publishingAndLimits() {
        var db=new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:directory;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"));
        var guard=mock(OwnershipGuard.class);
        var api=new DirectoryController(db,guard,null);
        api.initialize();
        api.save("stores",new Entry(null,"Central","12 Main","9-18",true,null,null,null,null,null,null,null));
        assertThat(api.list("stores")).hasSize(1);
        assertThat(api.list("brands")).isEmpty();
        var id=(Integer)api.manage("stores").get(0).get("id");
        api.save("stores",new Entry(id,"Central","12 Main","9-18",false,null,null,null,null,null,null,null));
        assertThat(api.list("stores")).isEmpty();
        var today=LocalDate.now();
        api.save("offers",new Entry(null,"Welcome",null,null,true,"welcome","FIXED",BigDecimal.TEN,BigDecimal.ZERO,1,today.minusDays(1),today.plusDays(1)));
        assertThat(api.list("offers")).hasSize(1);
        db.update("INSERT INTO coupon_uses VALUES(1,'WELCOME',10)");
        assertThat(api.list("offers")).isEmpty();
        verify(guard,times(4)).requireAdmin();
        assertThatThrownBy(()->new DirectoryController(db,new OwnershipGuard(db),null).manage("brands"))
            .isInstanceOf(RuntimeException.class);
    }
}
