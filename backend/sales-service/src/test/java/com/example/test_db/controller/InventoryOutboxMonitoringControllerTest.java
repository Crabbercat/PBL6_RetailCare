package com.example.test_db.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.test_db.inventory.InventoryOutboxMonitoring;
import com.example.test_db.security.ForbiddenException;
import com.example.test_db.security.OwnershipGuard;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

class InventoryOutboxMonitoringControllerTest {
    @AfterEach
    void clearRequest() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void requiresAuthenticatedStaff() {
        var monitoring = mock(InventoryOutboxMonitoring.class);
        var controller = new InventoryOutboxMonitoringController(monitoring,
                new OwnershipGuard(mock(JdbcTemplate.class)));
        var request = new MockHttpServletRequest();
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        assertThatThrownBy(controller::monitoring).isInstanceOf(ForbiddenException.class);

        request.addHeader("X-RetailCare-User-Id", "42");
        request.addHeader("X-RetailCare-Role-Id", "4");
        assertThatThrownBy(controller::monitoring).isInstanceOf(ForbiddenException.class);

        var staffRequest = new MockHttpServletRequest();
        staffRequest.addHeader("X-RetailCare-User-Id", "7");
        staffRequest.addHeader("X-RetailCare-Role-Id", "2");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(staffRequest));
        var snapshot = new InventoryOutboxMonitoring.Snapshot(List.of(), 0, 900, List.of());
        when(monitoring.snapshot()).thenReturn(snapshot);
        assertThat(controller.monitoring()).isSameAs(snapshot);
    }
}
