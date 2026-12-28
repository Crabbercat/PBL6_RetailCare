package com.retailcare.gateway;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "JWT_SECRET=storage-test-secret-with-at-least-32-chars",
        "GATEWAY_AUTH_REQUIRED=false",
        "retailcare.storage.location=../../infrastructure/storage"
})
@AutoConfigureMockMvc
class StorageWebConfigurationTest {
    @Autowired
    MockMvc mockMvc;

    @Test
    void servesCrawlImagesFromSharedStorage() throws Exception {
        byte[] image = Files.readAllBytes(Path.of("../../infrastructure/storage/products/crawl/3.jpg"));

        mockMvc.perform(get("/storage/products/crawl/3.jpg"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("image/jpeg"))
                .andExpect(content().bytes(image));
        assertThat(image).startsWith((byte) 0xff, (byte) 0xd8);
    }
}
