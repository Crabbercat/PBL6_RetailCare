package com.example.test_db.messaging;

import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/internal/events")
public class SalesEventController {
    private final RabbitTemplate rabbitTemplate;

    public SalesEventController(RabbitTemplate rabbitTemplate) {
        this.rabbitTemplate = rabbitTemplate;
    }

    @PostMapping("/test")
    public ResponseEntity<Map<String, Object>> publishTestEvent() {
        String eventId = UUID.randomUUID().toString();
        Map<String, Object> event = Map.of(
                "eventId", eventId,
                "eventType", "sales.inventory.test",
                "occurredAt", Instant.now().toString(),
                "correlationId", UUID.randomUUID().toString(),
                "payload", Map.of("source", "sales-service"));
        rabbitTemplate.convertAndSend(RetailCareMessagingConfig.EVENTS_EXCHANGE,
                "sales.inventory.test", event);
        return ResponseEntity.accepted().body(Map.of("eventId", eventId, "status", "published"));
    }
}
