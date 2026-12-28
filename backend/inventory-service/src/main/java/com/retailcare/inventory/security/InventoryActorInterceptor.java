package com.retailcare.inventory.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Records which signed-in user sent a request, taken from the verified token and
 * never from the request body. It does not authorize: internal calls from Sales
 * carry no user token and keep an empty actor.
 */
public class InventoryActorInterceptor implements HandlerInterceptor {
    public static final String ACTOR_ATTRIBUTE = "inventory.actor";

    private final InventoryAdminJwtVerifier tokenVerifier;

    public InventoryActorInterceptor(InventoryAdminJwtVerifier tokenVerifier) {
        this.tokenVerifier = tokenVerifier;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (authorization != null && authorization.startsWith("Bearer ")) {
            var claims = tokenVerifier.verifyAccessToken(authorization.substring(7).trim());
            if (claims != null) {
                try {
                    request.setAttribute(ACTOR_ATTRIBUTE, Long.valueOf(String.valueOf(claims.get("sub"))));
                } catch (NumberFormatException ignored) {
                    // A token without a numeric subject has no user to record.
                }
            }
        }
        return true;
    }

    /** The user id of the current request, or null for internal calls. */
    public static Integer currentActor() {
        RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
        Object actor = attributes == null ? null
                : attributes.getAttribute(ACTOR_ATTRIBUTE, RequestAttributes.SCOPE_REQUEST);
        return actor instanceof Number number ? Math.toIntExact(number.longValue()) : null;
    }
}
