"""Bearer-key proxy that sits in front of Ollama inside the Modal container.

Only the Assistant Gateway holds the key. Even with the key, only the Ollama
endpoints the Gateway needs are reachable, so a leaked key cannot pull, create
or delete models.
"""

from __future__ import annotations

import hmac
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from starlette.applications import Starlette
from starlette.background import BackgroundTask
from starlette.requests import Request
from starlette.responses import JSONResponse, Response, StreamingResponse
from starlette.routing import Route

ALLOWED_ROUTES: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/api/tags"),
        ("GET", "/api/version"),
        ("POST", "/api/chat"),
        ("POST", "/api/show"),
        ("POST", "/api/embed"),
    }
)

# Hop-by-hop headers must not be forwarded by a proxy (RFC 9110 section 7.6.1).
_HOP_BY_HOP = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "content-length",
    "host",
}


def is_authorized(header_value: str | None, api_key: str) -> bool:
    """Constant-time check of an `Authorization: Bearer <key>` header."""
    if not api_key or not header_value:
        return False
    scheme, _, token = header_value.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return False
    return hmac.compare_digest(token.strip().encode(), api_key.encode())


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"code": code, "message": message}, status_code=status)


def create_app(
    upstream: str,
    api_key: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> Starlette:
    """Build the proxy ASGI app. `transport` is only overridden in tests."""
    if not api_key:
        raise ValueError("LLM_API_KEY must be set")

    # No read timeout: a cold model load or a long generation can take minutes;
    # the Gateway enforces its own deadlines.
    client = httpx.AsyncClient(
        base_url=upstream,
        transport=transport,
        timeout=httpx.Timeout(connect=10.0, read=None, write=30.0, pool=30.0),
    )

    async def proxy(request: Request) -> Response:
        if not is_authorized(request.headers.get("authorization"), api_key):
            return _error(401, "UNAUTHORIZED", "Missing or invalid API key")
        if (request.method, request.url.path) not in ALLOWED_ROUTES:
            return _error(404, "NOT_FOUND", "Endpoint is not exposed")

        headers = {
            k: v
            for k, v in request.headers.items()
            if k.lower() not in _HOP_BY_HOP and k.lower() != "authorization"
        }
        upstream_request = client.build_request(
            request.method,
            request.url.path,
            params=request.query_params,
            headers=headers,
            content=await request.body(),
        )
        try:
            upstream_response = await client.send(upstream_request, stream=True)
        except httpx.HTTPError:
            return _error(502, "UPSTREAM_UNAVAILABLE", "Ollama is not reachable")

        response_headers = {
            k: v
            for k, v in upstream_response.headers.items()
            if k.lower() not in _HOP_BY_HOP
        }
        # Raw bytes are passed through, so Content-Encoding stays as upstream sent it.
        return StreamingResponse(
            upstream_response.aiter_raw(),
            status_code=upstream_response.status_code,
            headers=response_headers,
            background=BackgroundTask(upstream_response.aclose),
        )

    @asynccontextmanager
    async def lifespan(_app: Starlette) -> AsyncIterator[None]:
        yield
        await client.aclose()

    return Starlette(
        routes=[Route("/{path:path}", proxy, methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"])],
        lifespan=lifespan,
    )
