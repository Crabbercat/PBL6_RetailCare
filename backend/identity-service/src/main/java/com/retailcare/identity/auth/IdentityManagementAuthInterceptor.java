package com.retailcare.identity.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class IdentityManagementAuthInterceptor implements HandlerInterceptor {
    public static final int ADMIN_ROLE_ID = 1;

    private final JwtTokenService tokens;
    private final String internalNotificationToken;

    @Autowired
    public IdentityManagementAuthInterceptor(JwtTokenService tokens,
                                             @Value("${notifications.internal-token:}") String internalNotificationToken) {
        this.tokens = tokens;
        this.internalNotificationToken = internalNotificationToken;
    }

    public IdentityManagementAuthInterceptor(JwtTokenService tokens) {
        this(tokens, "");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!request.getRequestURI().startsWith("/api/v1/")) {
            return true;
        }

        if (isNotificationCreate(request) && internalNotificationToken != null
                && !internalNotificationToken.isBlank()
                && internalNotificationToken.equals(request.getHeader("X-Internal-Notification-Token"))) {
            request.setAttribute("notification.internal", true);
            return true;
        }

        String authorization = request.getHeader("Authorization");
        if (authorization == null || !authorization.startsWith("Bearer ")
                || authorization.substring("Bearer ".length()).isBlank()) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED, "Authentication required");
            return false;
        }

        Map<String, Object> claims = tokens.verify(authorization.substring("Bearer ".length()).trim(), "access");
        if (claims == null) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED, "Invalid or expired access token");
            return false;
        }

        try {
            int roleId = Integer.parseInt(String.valueOf(claims.get("role_id")));
            int actorUserId = Integer.parseInt(String.valueOf(claims.get("sub")));
            request.setAttribute("userId", actorUserId);
            request.setAttribute("roleId", roleId);
            if (isNotificationRequest(request)) {
                if (isNotificationUserPath(request)) {
                    Integer targetUserId = notificationUserId(request);
                    if (roleId != ADMIN_ROLE_ID && !Integer.valueOf(actorUserId).equals(targetUserId)) {
                        writeError(response, HttpServletResponse.SC_FORBIDDEN, "Notification belongs to another user");
                        return false;
                    }
                    if ("POST".equalsIgnoreCase(request.getMethod()) && roleId != ADMIN_ROLE_ID) {
                        writeError(response, HttpServletResponse.SC_FORBIDDEN, "Only trusted producers may create notifications");
                        return false;
                    }
                }
                return true;
            }
            if (roleId != ADMIN_ROLE_ID) {
                writeError(response, HttpServletResponse.SC_FORBIDDEN, "Insufficient permissions");
                return false;
            }
            return true;
        } catch (RuntimeException ex) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED, "Invalid access token claims");
            return false;
        }
    }

    private boolean isNotificationRequest(HttpServletRequest request) {
        return request.getRequestURI().contains("/notifications");
    }

    private boolean isNotificationCreate(HttpServletRequest request) {
        return "POST".equalsIgnoreCase(request.getMethod()) && isNotificationUserPath(request);
    }

    private boolean isNotificationUserPath(HttpServletRequest request) {
        return request.getRequestURI().matches("/api/v1/users/\\d+/notifications");
    }

    private Integer notificationUserId(HttpServletRequest request) {
        Matcher matcher = Pattern.compile("/api/v1/users/(\\d+)/notifications").matcher(request.getRequestURI());
        return matcher.matches() ? Integer.valueOf(matcher.group(1)) : null;
    }

    private void writeError(HttpServletResponse response, int status, String message) {
        response.setStatus(status);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        try {
            response.getWriter().write("{\"message\":\"" + escapeJson(message) + "\"}");
        } catch (java.io.IOException ignored) {
            // The response status is still useful if the client disconnected.
        }
    }

    private String escapeJson(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
