"""Modal app: Ollama on a GPU behind a Bearer-key HTTPS endpoint (detailed-spec 9.4.2).

Deployed by setup.sh / setup.cmd (`modal deploy app.py`), which also points the Assistant Gateway at it.
Settings: config.json next to this file (`gpu`, `scaledownWindowMinutes`; env GPU / SCALEDOWN_WINDOW_MINUTES override
them) and LLM_MODEL from the environment (the Gateway's llm.model, set by the setup script). They are read at deploy
time and baked into the image, so the container runs with exactly what was deployed; nothing has a default in code.
The API key lives in the Modal secret SECRET_NAME, which the setup script writes.
"""

from __future__ import annotations

import contextlib
import hmac
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

import modal

APP_NAME = "repair-assistant-llm"
SECRET_NAME = "repair-assistant-llm-key"  # holds LLM_API_KEY; same name in setup.sh / setup.cmd
OLLAMA_PORT = 11434
MINUTES = 60
CONFIG_FILE = Path(__file__).with_name("config.json")
FILE_KEYS = {"gpu": str, "scaledownWindowMinutes": int}

# The only Ollama endpoints the Gateway needs: even with the key, nobody can pull, create or delete models.
ALLOWED_ROUTES = frozenset(
    {("GET", "/api/tags"), ("GET", "/api/version"), ("POST", "/api/chat"), ("POST", "/api/show"), ("POST", "/api/embed")}
)
# Hop-by-hop headers must not be forwarded by a proxy (RFC 9110 section 7.6.1).
HOP_BY_HOP = {
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer",
    "transfer-encoding", "upgrade", "content-length", "host",
}


def env_name(key: str) -> str:
    return re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", key).upper()


def load_config(env: dict[str, str]) -> dict:
    """Every problem at once: config.json keys (env overrides) plus LLM_MODEL."""
    try:
        raw = json.loads(CONFIG_FILE.read_text())
    except FileNotFoundError:
        return {"problems": [f"không tìm thấy {CONFIG_FILE.name} cạnh app.py"]}
    except json.JSONDecodeError as error:
        return {"problems": [f"{CONFIG_FILE.name} không phải JSON hợp lệ: {error}"]}
    if not isinstance(raw, dict):
        return {"problems": [f"{CONFIG_FILE.name} phải là object"]}
    for key, kind in FILE_KEYS.items():
        value = env.get(env_name(key))
        if value is not None:
            raw[key] = int(value) if kind is int and value.strip().isdigit() else value
    problems = [f'{CONFIG_FILE.name}: khóa lạ "{key}"' for key in raw if key not in FILE_KEYS]
    for key, kind in FILE_KEYS.items():
        value = raw.get(key)
        if value is None:
            problems.append(f'{CONFIG_FILE.name}: thiếu "{key}"')
        elif kind is str and (not isinstance(value, str) or not value.strip()):
            problems.append(f'{CONFIG_FILE.name}: "{key}" phải là chuỗi không rỗng')
        elif kind is int and (isinstance(value, bool) or not isinstance(value, int) or value <= 0):
            problems.append(f'{CONFIG_FILE.name}: "{key}" phải là số nguyên > 0')
    if not env.get("LLM_MODEL", "").strip():
        problems.append("thiếu biến môi trường LLM_MODEL (llm.model của Gateway): chạy setup.sh / setup.cmd")
    return {"problems": problems} if problems else {**raw, "chatModel": env["LLM_MODEL"].strip()}


def config_error_box(problems: list[str]) -> str:
    """A boxed, red message: short, and impossible to miss among the Modal CLI output."""
    lines = ["✖  KHÔNG DEPLOY ĐƯỢC LÊN MODAL", "", *[f"   • {p}" for p in problems], "", "   Sửa config.json rồi chạy lại."]
    width = lambda text: len(unicodedata.normalize("NFC", text))  # noqa: E731
    inner = max(map(width, lines)) + 2
    rows = [f"┃ {line}{' ' * (inner - width(line) - 1)}┃" for line in lines]
    box = "\n".join([f"┏{'━' * inner}┓", *rows, f"┗{'━' * inner}┛"])
    return f"\x1b[1;31m{box}\x1b[0m" if sys.stderr.isatty() else box


if modal.is_local():
    CONFIG = load_config(dict(os.environ))
    if "problems" in CONFIG:
        sys.stderr.write(f"\n{config_error_box(CONFIG['problems'])}\n\n")
        sys.exit(1)
else:
    # Inside the container: the values deployed with the image.
    CONFIG = json.loads(os.environ["REPAIR_LLM_CONFIG"])

CHAT_MODEL = CONFIG["chatModel"]


def _wait_for_ollama(proc: subprocess.Popen, timeout: float = 120) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"ollama serve exited with code {proc.returncode}")
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{OLLAMA_PORT}/api/version", timeout=2):
                return
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)
    raise TimeoutError("ollama serve did not become ready")


def _pull_model() -> None:
    """Image build step: bake the model weights into the image for faster cold starts."""
    proc = subprocess.Popen(["ollama", "serve"])
    try:
        _wait_for_ollama(proc)
        subprocess.run(["ollama", "pull", CHAT_MODEL], check=True)
    finally:
        proc.terminate()
        proc.wait()


def is_authorized(header_value: str | None, api_key: str) -> bool:
    """Constant-time check of an `Authorization: Bearer <key>` header."""
    if not api_key or not header_value:
        return False
    scheme, _, token = header_value.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return False
    return hmac.compare_digest(token.strip().encode(), api_key.encode())


def create_proxy(upstream: str, api_key: str, transport=None):
    """Bearer-key proxy in front of Ollama; the key is not forwarded. `transport` is only overridden in tests."""
    import httpx
    from starlette.applications import Starlette
    from starlette.background import BackgroundTask
    from starlette.responses import JSONResponse, StreamingResponse
    from starlette.routing import Route

    if not api_key:
        raise ValueError("LLM_API_KEY must be set")
    # No read timeout: a cold model load or a long generation can take minutes; the Gateway enforces its own deadlines.
    client = httpx.AsyncClient(
        base_url=upstream, transport=transport, timeout=httpx.Timeout(connect=10.0, read=None, write=30.0, pool=30.0)
    )

    async def proxy(request):
        if not is_authorized(request.headers.get("authorization"), api_key):
            return JSONResponse({"code": "UNAUTHORIZED", "message": "Missing or invalid API key"}, status_code=401)
        if (request.method, request.url.path) not in ALLOWED_ROUTES:
            return JSONResponse({"code": "NOT_FOUND", "message": "Endpoint is not exposed"}, status_code=404)
        headers = {k: v for k, v in request.headers.items() if k.lower() not in HOP_BY_HOP and k.lower() != "authorization"}
        upstream_request = client.build_request(
            request.method, request.url.path, params=request.query_params, headers=headers, content=await request.body()
        )
        try:
            response = await client.send(upstream_request, stream=True)
        except httpx.HTTPError:
            return JSONResponse({"code": "UPSTREAM_UNAVAILABLE", "message": "Ollama is not reachable"}, status_code=502)
        # Raw bytes are passed through, so Content-Encoding stays as upstream sent it.
        return StreamingResponse(
            response.aiter_raw(),
            status_code=response.status_code,
            headers={k: v for k, v in response.headers.items() if k.lower() not in HOP_BY_HOP},
            background=BackgroundTask(response.aclose),
        )

    @contextlib.asynccontextmanager
    async def lifespan(_app):
        yield
        await client.aclose()

    return Starlette(
        routes=[Route("/{path:path}", proxy, methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"])],
        lifespan=lifespan,
    )


image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("curl", "ca-certificates", "zstd")
    .run_commands("curl -fsSL https://ollama.com/install.sh | sh")
    .pip_install("starlette>=1.10", "httpx>=0.28")
    .env({"REPAIR_LLM_CONFIG": json.dumps(CONFIG), "OLLAMA_KEEP_ALIVE": "-1"})
    .run_function(_pull_model)
)

app = modal.App(APP_NAME)


@app.cls(
    image=image,
    gpu=CONFIG["gpu"],
    secrets=[modal.Secret.from_name(SECRET_NAME)],
    # Keep the container warm long enough for one conversation, then let Modal scale to zero.
    scaledown_window=CONFIG["scaledownWindowMinutes"] * MINUTES,
    startup_timeout=10 * MINUTES,
    timeout=10 * MINUTES,
    max_containers=1,
)
@modal.concurrent(max_inputs=8)
class OllamaServer:
    @modal.enter()
    def start(self) -> None:
        self.proc = subprocess.Popen(["ollama", "serve"], env={**os.environ, "OLLAMA_HOST": f"127.0.0.1:{OLLAMA_PORT}"})
        _wait_for_ollama(self.proc)
        # Load the weights onto the GPU now, so the first chat request does not pay for it.
        warmup = urllib.request.Request(
            f"http://127.0.0.1:{OLLAMA_PORT}/api/generate",
            data=json.dumps({"model": CHAT_MODEL, "keep_alive": -1}).encode(),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(warmup, timeout=5 * MINUTES):
            pass

    @modal.exit()
    def stop(self) -> None:
        self.proc.terminate()
        self.proc.wait()

    @modal.asgi_app()
    def web(self):
        return create_proxy(f"http://127.0.0.1:{OLLAMA_PORT}", os.environ["LLM_API_KEY"])
