package com.retailcare.inventory.security;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class InventoryAdminWebConfiguration implements WebMvcConfigurer {
    private final InventoryAdminAuthorizationInterceptor authorizationInterceptor;
    private final InventoryAdminJwtVerifier tokenVerifier;

    public InventoryAdminWebConfiguration(InventoryAdminAuthorizationInterceptor authorizationInterceptor,
            InventoryAdminJwtVerifier tokenVerifier) {
        this.authorizationInterceptor = authorizationInterceptor;
        this.tokenVerifier = tokenVerifier;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new org.springframework.web.servlet.HandlerInterceptor() {
            @Override public boolean preHandle(jakarta.servlet.http.HttpServletRequest request,
                    jakarta.servlet.http.HttpServletResponse response, Object handler) {
                if (java.util.Set.of("GET","HEAD","OPTIONS").contains(request.getMethod())) return true;
                if (handler instanceof org.springframework.web.method.HandlerMethod method) {
                    String controller=method.getBeanType().getSimpleName();
                    if (controller.equals("ProcurementController") && request.getRequestURI().contains("/purchase_orders")
                            && !request.getRequestURI().contains("/procurement/"))
                        throw new org.springframework.web.server.ResponseStatusException(
                            org.springframework.http.HttpStatus.METHOD_NOT_ALLOWED,"Use procurement and receiving");
                    if (controller.equals("InventoryCrudController") || controller.equals("TransactionController"))
                        throw new org.springframework.web.server.ResponseStatusException(
                            org.springframework.http.HttpStatus.METHOD_NOT_ALLOWED,"Use stock transactions");
                }
                return true;
            }
        }).addPathPatterns("/api/v1/inventory/**","/api/purchase_orders/**");
        registry.addInterceptor(new InventoryActorInterceptor(tokenVerifier))
                .addPathPatterns("/api/v1/inventory/**");
        registry.addInterceptor(authorizationInterceptor)
                .addPathPatterns("/api/admin/**", "/api/product_prices/**", "/api/procurement/**", "/api/suppliers/**",
                        "/api/purchase_orders/**", "/api/purchase_order_items/**");
    }
}
