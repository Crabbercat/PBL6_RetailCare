package com.retailcare.inventory.security;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class InventoryAdminWebConfiguration implements WebMvcConfigurer {
    private final InventoryAdminAuthorizationInterceptor authorizationInterceptor;

    public InventoryAdminWebConfiguration(InventoryAdminAuthorizationInterceptor authorizationInterceptor) {
        this.authorizationInterceptor = authorizationInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(authorizationInterceptor)
                .addPathPatterns("/api/admin/**");
    }
}
