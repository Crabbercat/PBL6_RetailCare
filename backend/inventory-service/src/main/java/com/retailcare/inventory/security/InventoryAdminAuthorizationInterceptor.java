package com.retailcare.inventory.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.retailcare.inventory.controller.ReceivingController;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@Component
public class InventoryAdminAuthorizationInterceptor implements HandlerInterceptor {
    private final InventoryAdminJwtVerifier tokenVerifier;
    private final ObjectMapper objectMapper;

    public InventoryAdminAuthorizationInterceptor(
            InventoryAdminJwtVerifier tokenVerifier,
            ObjectMapper objectMapper) {
        this.tokenVerifier = tokenVerifier;
        this.objectMapper = objectMapper;
    }

    @Override
    public boolean preHandle(
            HttpServletRequest request,
            HttpServletResponse response,
            Object handler) throws IOException {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        if (handler instanceof HandlerMethod method &&
                method.getBeanType() == com.retailcare.inventory.controller.CatalogController.class &&
                ("GET".equals(request.getMethod()) || "HEAD".equals(request.getMethod()))) return true;

        String authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            return reject(response, HttpStatus.UNAUTHORIZED, "A valid bearer token is required");
        }
        var claims = tokenVerifier.verifyAccessToken(authorization.substring(7).trim());
        if (claims == null || !hasValidIdentity(claims.get("sub"), claims.get("role_id"))) {
            return reject(response, HttpStatus.UNAUTHORIZED, "Bearer token is invalid or expired");
        }
        long roleId = claimAsLong(claims.get("role_id"));
        // Purchase orders are handled by staff and managers too; the controller checks each action.
        boolean staffAllowed = false;
        if (roleId <= 3 && handler instanceof HandlerMethod method) {
            Class<?> controller = method.getBeanType();
            boolean read = "GET".equals(request.getMethod()) || "HEAD".equals(request.getMethod());
            boolean workflow = com.retailcare.inventory.procurement.ProcurementController.class.isAssignableFrom(controller);
            boolean legacy = com.retailcare.inventory.controller.ProcurementController.class.isAssignableFrom(controller);
            staffAllowed = ReceivingController.class.isAssignableFrom(controller)
                    || (read && (workflow || legacy))
                    || (workflow && "createOrder".equals(method.getMethod().getName()));
        }
        if (roleId != 1L && !staffAllowed) {
            return reject(response, HttpStatus.FORBIDDEN, "Administrator permission is required");
        }
        request.setAttribute("inventory.actor",claimAsLong(claims.get("sub")));
        request.setAttribute("inventory.role", roleId);
        return true;
    }

    private boolean hasValidIdentity(Object subject, Object role) {
        Long userId = claimAsLong(subject);
        Long roleId = claimAsLong(role);
        return userId != null && userId > 0 && roleId != null && roleId > 0;
    }

    private Long claimAsLong(Object value) {
        try {
            if (value instanceof Number number) {
                return new BigDecimal(number.toString()).longValueExact();
            }
            return value == null ? null : Long.valueOf(String.valueOf(value));
        } catch (ArithmeticException | NumberFormatException exception) {
            return null;
        }
    }

    private boolean reject(HttpServletResponse response, HttpStatus status, String message) throws IOException {
        response.setStatus(status.value());
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        objectMapper.writeValue(response.getOutputStream(), Map.of(
                "code", status == HttpStatus.UNAUTHORIZED ? "UNAUTHORIZED" : "FORBIDDEN",
                "message", message, "details", List.of()));
        return false;
    }
}
