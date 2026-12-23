package com.example.test_db;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.ArrayList;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class SalesNotificationsTest {
    @Test void onlyAcknowledgedDeliveryRemovesEvent() throws Exception {
        var db = mock(JdbcTemplate.class);
        var requests = new ArrayList<String>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/users/42/notifications", exchange -> {
            requests.add(exchange.getRequestHeaders().getFirst("X-Internal-Notification-Token")
                    + new String(exchange.getRequestBody().readAllBytes()));
            exchange.sendResponseHeaders(requests.size() == 1 ? 503 : 201, -1);
            exchange.close();
        });
        server.start();
        try {
            var sender = new SalesNotifications(db, "http://127.0.0.1:" + server.getAddress().getPort(), "internal");
            var event = new SalesNotifications.Event(8, 42, "Order #3 - Payment: SUCCESS");
            sender.deliver(event);
            verifyNoInteractions(db);
            sender.deliver(event);
            verify(db).update("DELETE FROM sales_notifications WHERE id=?", 8L);
            assertThat(requests).hasSize(2);
            assertThat(requests.get(0)).startsWith("internal").contains("sales:8", "Payment: SUCCESS");
            assertThat(requests.get(1)).isEqualTo(requests.get(0));
        } finally {
            server.stop(0);
        }
    }
}
