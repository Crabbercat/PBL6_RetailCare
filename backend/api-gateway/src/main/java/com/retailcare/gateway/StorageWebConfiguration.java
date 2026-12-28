package com.retailcare.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.nio.file.Path;

@Configuration
public class StorageWebConfiguration implements WebMvcConfigurer {
    private final String storageLocation;

    public StorageWebConfiguration(@Value("${retailcare.storage.location}") String storageLocation) {
        this.storageLocation = Path.of(storageLocation).toAbsolutePath().normalize().toUri().toString();
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/storage/**")
                .addResourceLocations(storageLocation);
    }
}
