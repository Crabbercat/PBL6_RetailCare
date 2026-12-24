package com.retailcare.gateway;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

@Component
public class GatewayAuthInterceptor implements HandlerInterceptor {
    private static final Pattern USER_NOTIFICATIONS_PATH = Pattern.compile(
            "/api/identity/v1/users/\\d+/notifications");
    private static final Pattern NOTIFICATION_ACTION_PATH = Pattern.compile(
            "/api/identity/v1/notifications/\\d+(?:/read)?");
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
        String path = request.getRequestURI().replaceFirst("/+$", "")
                .replaceFirst("^/api/v1/(identity|catalog|inventory|sales|repair)(?=/|$)", "/api/$1");
        if (request.getRequestURI().startsWith("/api/v1/identity/")
                && !path.startsWith("/api/identity/auth/")) {
            path = path.replaceFirst("^/api/identity/", "/api/identity/v1/");
        }
        if (!required || !path.startsWith("/api/") || PUBLIC_IDENTITY_AUTH_PATHS.contains(path)
                || isPublicRead(request, path)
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
        // Identity management endpoints are admin-only, but a signed-in user must
        // be able to read and update their own notifications. The identity service
        // remains the source of truth for ownership checks on the user id and
        // notification id, so the gateway only needs to allow these exact shapes.
        if (path.startsWith("/api/identity/users") && roleId != 1
                && !isUserNotificationRequest(path)) {
            return reject(response, "Administrator permission is required", 403);
        }
        if (path.startsWith("/api/identity/v1/") && roleId != 1 && !isUserNotificationRequest(path)) {
            return reject(response, "Administrator permission is required", 403);
        }
        if (!Set.of(1,2,3).contains(roleId)) {
            boolean staffRepair = path.startsWith("/api/repair/") &&
                (path.matches(".*/repair-records/[0-9]+/(status|diagnosis|completion)/?")
                || (path.matches(".*/service-requests/?") && "GET".equals(request.getMethod())
                    && request.getParameter("customer_id")==null));
            if (staffRepair || (path.startsWith("/api/inventory") && !"GET".equals(request.getMethod())))
                return reject(response,"Staff permission is required",403);
        }
        if (path.startsWith("/api/catalog/admin/") && roleId == 4) return reject(response, "Staff permission is required", 403);
        if (path.startsWith("/api/catalog/") && !"GET".equalsIgnoreCase(request.getMethod()) && roleId > 3) {
            return reject(response, "Staff permission is required", 403);
        }
        if (path.startsWith("/api/catalog/purchase-orders") && roleId > 2) return reject(response, "Manager permission is required", 403);
        if (path.startsWith("/api/catalog/suppliers") && !Set.of(1, 2, 3).contains(roleId)) return reject(response, "Staff permission is required", 403);
        return true;
    }

    private boolean isUserNotificationRequest(String path) {
        return USER_NOTIFICATIONS_PATH.matcher(path).matches()
                || NOTIFICATION_ACTION_PATH.matcher(path).matches();
    }

    private boolean isPublicRead(HttpServletRequest request, String path) {
        if (!"GET".equalsIgnoreCase(request.getMethod())) return false;
        return path.matches("/api/sales/directory/(brands|stores|offers)")
                || path.equals("/api/inventory")
                || path.startsWith("/api/catalog/categories")
                || path.startsWith("/api/catalog/products")
                || path.startsWith("/api/catalog/product_variants")
                || path.startsWith("/api/catalog/product_prices");
    }

    private boolean reject(HttpServletResponse response, String message) throws Exception { return reject(response, message, 401); }
    private boolean reject(HttpServletResponse response, String message, int status) throws Exception {
        response.setStatus(status); response.setContentType("application/json");
        response.getWriter().write("{\"code\":\"" + (status == 401 ? "UNAUTHORIZED" : "FORBIDDEN")
                + "\",\"message\":\"" + message.replace("\\", "\\\\").replace("\"", "\\\"")
                + "\",\"details\":[]}");
        return false;
    }
}
