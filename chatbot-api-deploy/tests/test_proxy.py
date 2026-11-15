import json

import httpx
import pytest

from chatbot_api_deploy.proxy import create_app, is_authorized

KEY = "test-key-123"


def upstream_handler(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/api/chat":
        assert "authorization" not in request.headers, "the key must not reach Ollama"
        lines = [{"message": {"content": "Xin"}, "done": False}, {"message": {"content": " chào"}, "done": True}]
        body = "".join(json.dumps(line) + "\n" for line in lines)
        # A real stream (not preloaded content), like a streaming Ollama reply.
        return httpx.Response(200, stream=httpx.ByteStream(body.encode()), headers={"content-type": "application/x-ndjson"})
    if request.url.path == "/api/tags":
        return httpx.Response(200, json={"models": [{"name": "qwen3:8b"}]})
    return httpx.Response(500)


@pytest.fixture
def client():
    app = create_app("http://ollama", KEY, transport=httpx.MockTransport(upstream_handler))
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://proxy")


@pytest.mark.parametrize(
    "header,expected",
    [
        (f"Bearer {KEY}", True),
        (f"bearer {KEY}", True),
        ("Bearer wrong", False),
        (KEY, False),
        ("Basic abc", False),
        (None, False),
        ("Bearer ", False),
    ],
)
def test_is_authorized(header, expected):
    assert is_authorized(header, KEY) is expected


def test_empty_key_is_rejected_at_startup():
    with pytest.raises(ValueError):
        create_app("http://ollama", "")


@pytest.mark.anyio
async def test_rejects_missing_key(client):
    response = await client.get("/api/tags")
    assert response.status_code == 401


@pytest.mark.anyio
async def test_streams_chat_with_valid_key(client):
    response = await client.post("/api/chat", headers={"Authorization": f"Bearer {KEY}"}, json={"model": "x", "messages": []})
    assert response.status_code == 200
    lines = [json.loads(line) for line in response.text.splitlines()]
    assert "".join(line["message"]["content"] for line in lines) == "Xin chào"


@pytest.mark.anyio
@pytest.mark.parametrize("method,path", [("POST", "/api/pull"), ("DELETE", "/api/delete"), ("POST", "/api/create"), ("GET", "/")])
async def test_blocks_endpoints_outside_allowlist(client, method, path):
    response = await client.request(method, path, headers={"Authorization": f"Bearer {KEY}"})
    assert response.status_code == 404


@pytest.mark.anyio
async def test_reports_unreachable_upstream():
    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down")

    app = create_app("http://ollama", KEY, transport=httpx.MockTransport(boom))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://proxy") as c:
        response = await c.get("/api/tags", headers={"Authorization": f"Bearer {KEY}"})
    assert response.status_code == 502


@pytest.fixture
def anyio_backend():
    return "asyncio"
