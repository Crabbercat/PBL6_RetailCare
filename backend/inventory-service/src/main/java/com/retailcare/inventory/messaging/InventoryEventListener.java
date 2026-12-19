package com.retailcare.inventory.messaging;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.annotation.Exchange;
import org.springframework.amqp.rabbit.annotation.Queue;
import org.springframework.amqp.rabbit.annotation.QueueBinding;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class InventoryEventListener {
    private static final Logger log = LoggerFactory.getLogger(InventoryEventListener.class);

    @RabbitListener(bindings = @QueueBinding(
            value = @Queue(name = "inventory.events", durable = "true",
                    arguments = {
                            @org.springframework.amqp.rabbit.annotation.Argument(
                                    name = "x-dead-letter-exchange", value = "retailcare.dlx"),
                            @org.springframework.amqp.rabbit.annotation.Argument(
                                    name = "x-dead-letter-routing-key", value = "retailcare.dlq")
                    }),
            exchange = @Exchange(name = "retailcare.events", type = "topic", durable = "true"),
            key = "sales.inventory.#"))
    public void onEvent(Map<String, Object> event) {
        log.info("inventory_event_received event_id={} event_type={} correlation_id={}",
                event.get("eventId"), event.get("eventType"), event.get("correlationId"));
    }
}
