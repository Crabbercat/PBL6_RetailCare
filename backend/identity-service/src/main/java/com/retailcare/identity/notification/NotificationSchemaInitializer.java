package com.retailcare.identity.notification;

import jakarta.annotation.PostConstruct;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class NotificationSchemaInitializer {
    private final JdbcTemplate jdbc;

    public NotificationSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostConstruct
    void initialize() {
        jdbc.execute("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS event_key VARCHAR(200)");
        jdbc.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_notifications_user_event_key "
                + "ON notifications (user_id, event_key) WHERE event_key IS NOT NULL");
    }
}
