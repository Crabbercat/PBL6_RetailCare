package com.retailcare.gateway;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.Map;
import java.util.Set;

@Component
public class GatewayAuthInterceptor implements HandlerInterceptor {
    private static final Set<String> PUBLIC_IDENTITY_AUTH_PATHS = Set.of(
            "/api/identity/auth/register",
            "/api/identity/auth/login",
            "/api/identity/auth/refresh",
            "/api/identity/auth/logout",
            "/api/identity/auth/forgot-password",
            "/api/identity/auth/reset-password",
            "/api/identity/auth/verify-email",
            "/api/identity/auth/request-email-verification"
    );
    private final JwtTokenVerifier verifier;
    private final boolean required;
    public GatewayAuthInterceptor(JwtTokenVerifier verifier, @Value("${security.required:true}") boolean required) { this.verifier = verifier; this.required = required; }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        // Treat `/api/inventory` and `/api/inventory/` identically. The frontend
        // URL builder currently emits a trailing slash for the collection URL.
        String path = request.getRequestURI().replaceFirst("/+$", "");
        String canonicalPath = path.startsWith("/api/v1/")
                ? path.replaceFirst("^/api/v1/", "/api/")
                : path;
        if (!required || !canonicalPath.startsWith("/api/") || PUBLIC_IDENTITY_AUTH_PATHS.contains(canonicalPath)
                || isPublicRead(request, canonicalPath)
                || "OPTIONS".equalsIgnoreCase(request.getMethod())) return true;
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith("Bearer ")) return reject(response, "Bearer token is required");
        String rawToken = header.substring(7).trim();
        if (rawToken.isBlank()) return reject(response, "Bearer token is required");
        Map<String, Object> claims = verifier.verifyAccess(rawToken);
        if (claims == null) return reject(response, "Bearer token is invalid or expired");
        Integer userId;
        Integer roleId;
        try {
            userId = Integer.valueOf(String.valueOf(claims.get("sub")));
            roleId = Integer.valueOf(String.valueOf(claims.get("role_id")));
        } catch (RuntimeException invalidClaims) {
            return reject(response, "Bearer token claims are invalid");
        }
        request.setAttribute("retailcare.userId", userId);
        request.setAttribute("retailcare.roleId", roleId);
        if (canonicalPath.startsWith("/api/identity/users") && roleId != 1) return reject(response, "Administrator permission is required", 403);
        if (canonicalPath.startsWith("/api/catalog/admin/") && roleId == 4) return reject(response, "Staff permission is required", 403);
        if (canonicalPath.startsWith("/api/catalog/") && !"GET".equalsIgnoreCase(request.getMethod()) && roleId > 3) {
            return reject(response, "Staff permission is required", 403);
        }
        if (canonicalPath.startsWith("/api/catalog/purchase-orders") && roleId > 2) return reject(response, "Manager permission is required", 403);
        if (canonicalPath.startsWith("/api/catalog/suppliers") && !Set.of(1, 2, 3).contains(roleId)) return reject(response, "Staff permission is required", 403);
        return true;
    }

    private boolean isPublicRead(HttpServletRequest request, String path) {
        if (!"GET".equalsIgnoreCase(request.getMethod())) return false;
        return path.equals("/api/inventory")
                || path.startsWith("/api/catalog/categories")
                || path.startsWith("/api/catalog/products")
                || path.startsWith("/api/catalog/product_variants")
                || path.startsWith("/api/catalog/product_prices");
    }

    private boolean reject(HttpServletResponse response, String message) throws Exception { return reject(response, message, 401); }
    private boolean reject(HttpServletResponse response, String message, int status) throws Exception {
        response.setStatus(status); response.setContentType("application/json");
        response.getWriter().write("{\"message\":\"" + message.replace("\\", "\\\\").replace("\"", "\\\"") + "\"}");
        return false;
    }
}
