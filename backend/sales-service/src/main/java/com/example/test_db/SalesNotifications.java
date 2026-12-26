package com.example.test_db;

import jakarta.annotation.PostConstruct;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.DependsOn;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.http.client.SimpleClientHttpRequestFactory;

@Component
@DependsOn("salesSchemaInitializer")
public class SalesNotifications {
    private final JdbcTemplate db;
    private final RestClient client;
    private final String token;

    public SalesNotifications(JdbcTemplate db, @Value("${IDENTITY_SERVICE_URL:http://localhost:8101}") String url,
                              @Value("${NOTIFICATION_INTERNAL_TOKEN:}") String token) {
        this.db = db;
        this.token = token;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(1500);
        factory.setReadTimeout(3000);
        client = RestClient.builder().baseUrl(url).requestFactory(factory).build();
    }

    @PostConstruct
    void initialize() throws java.sql.SQLException {
        // This outbox relies on PostgreSQL row triggers; H2 has no PL/pgSQL.
        try (var connection = db.getDataSource().getConnection()) {
            if ("H2".equals(connection.getMetaData().getDatabaseProductName())) return;
        }
        db.execute("""
            CREATE TABLE IF NOT EXISTS sales_notifications (
              id BIGSERIAL PRIMARY KEY, user_id INT NOT NULL, message TEXT NOT NULL,
              next_attempt TIMESTAMPTZ NOT NULL DEFAULT now(), attempts INT NOT NULL DEFAULT 0)
            """);
        db.execute("""
            CREATE OR REPLACE FUNCTION enqueue_sales_notification() RETURNS trigger AS $$
            DECLARE recipient INT; description TEXT;
            BEGIN
              IF TG_OP='UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
              IF TG_TABLE_NAME='orders' THEN
                IF TG_OP='UPDATE' AND NEW.status IN ('RESERVING','COMMITTING','CANCELLING') THEN RETURN NEW; END IF;
                description := CASE WHEN TG_OP='INSERT' THEN 'Order created' ELSE 'Order: ' || NEW.status END;
              ELSIF TG_TABLE_NAME='payments' THEN
                description := 'Payment: ' || NEW.status;
              ELSE
                description := NEW.type || ' request: ' || NEW.status;
              END IF;
              SELECT c.user_id INTO recipient FROM orders o JOIN customers c USING(customer_id)
                WHERE o.order_id=NEW.order_id;
              IF recipient IS NOT NULL THEN
                INSERT INTO sales_notifications(user_id,message)
                  VALUES(recipient, 'Order #' || NEW.order_id || ' - ' || description);
              END IF;
              RETURN NEW;
            END;
            $$ LANGUAGE plpgsql
            """);
        for (String table : java.util.List.of("orders", "payments", "payment_cases")) {
            db.execute("CREATE OR REPLACE TRIGGER notify_sales AFTER INSERT OR UPDATE OF status ON "
                    + table + " FOR EACH ROW EXECUTE FUNCTION enqueue_sales_notification()");
        }
        initialized = true;
    }

    private boolean initialized;

    record Event(long id, int user, String message) {}

    @Scheduled(fixedDelay = 3000)
    public void send() {
        if (token.isBlank() || !initialized) return;
        var batch = db.query("""
            UPDATE sales_notifications SET next_attempt=now()+interval '2 minutes', attempts=attempts+1
            WHERE id IN (SELECT id FROM sales_notifications WHERE next_attempt<=now()
              ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED)
            RETURNING id,user_id,message
            """, (rs,n) -> new Event(rs.getLong(1),rs.getInt(2),rs.getString(3)));
        batch.sort(java.util.Comparator.comparingLong(Event::id));
        for (Event event : batch) {
            deliver(event);
        }
    }

    void deliver(Event event) {
        try {
            client.post().uri("/api/v1/users/{id}/notifications",event.user())
                .header("X-Internal-Notification-Token",token)
                .body(Map.of("message",event.message(),"eventKey","sales:"+event.id()))
                .retrieve().toBodilessEntity();
            db.update("DELETE FROM sales_notifications WHERE id=?",event.id());
        } catch (RuntimeException failure) {
            System.getLogger(getClass().getName()).log(System.Logger.Level.WARNING,
                    "Sales notification {0} pending retry", event.id());
        }
    }
}
