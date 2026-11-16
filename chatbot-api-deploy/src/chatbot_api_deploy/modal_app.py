"""Modal app: Ollama on a GPU behind a Bearer-key HTTPS endpoint (detailed-spec 9.4.2).

Deploy:  uv run modal deploy src/chatbot_api_deploy/modal_app.py
Settings come from config.json next to pyproject.toml, read at deploy time and baked into the image, so the
container runs with exactly what was deployed; nothing has a default in code. The printed URL goes into
LLM_BASE_URL of the Assistant Gateway, and the key stored in the Modal secret goes into LLM_API_KEY.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

from pathlib import Path

import modal

from chatbot_api_deploy.config import ConfigError, format_config_error, load_config

APP_NAME = "repair-assistant-llm"
SECRET_NAME = "repair-assistant-llm-key"  # must contain LLM_API_KEY
OLLAMA_PORT = 11434
MINUTES = 60
CONFIG_FILE = Path(__file__).resolve().parents[2] / "config.json"

if modal.is_local():
    try:
        CONFIG = load_config(json.loads(CONFIG_FILE.read_text()) if CONFIG_FILE.exists() else None, CONFIG_FILE.name, os.environ)
    except (ConfigError, json.JSONDecodeError) as error:
        problems = error.problems if isinstance(error, ConfigError) else [f"config.json không phải JSON hợp lệ: {error}"]
        sys.stderr.write(f"\n{format_config_error('KHÔNG DEPLOY ĐƯỢC LÊN MODAL', problems, 'Sửa config.json rồi chạy lại.')}\n\n")
        sys.exit(1)
else:
    # Inside the container: the values deployed with the image.
    CONFIG = json.loads(os.environ["REPAIR_LLM_CONFIG"])

CHAT_MODEL = CONFIG["chatModel"]
GPU = CONFIG["gpu"]
# Keep the container warm long enough for one conversation, then let Modal scale to zero.
SCALEDOWN_WINDOW = CONFIG["scaledownWindowMinutes"] * MINUTES


def _wait_for_ollama(proc: subprocess.Popen, timeout: float = 120) -> None:
    deadline = time.monotonic() + timeout
    url = f"http://127.0.0.1:{OLLAMA_PORT}/api/version"
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"ollama serve exited with code {proc.returncode}")
        try:
            with urllib.request.urlopen(url, timeout=2):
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


image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("curl", "ca-certificates", "zstd")
    .run_commands("curl -fsSL https://ollama.com/install.sh | sh")
    .pip_install("starlette>=1.10", "httpx>=0.28")
    .env({"REPAIR_LLM_CONFIG": json.dumps(CONFIG), "CHAT_MODEL": CHAT_MODEL, "OLLAMA_KEEP_ALIVE": "-1"})
    .run_function(_pull_model)
    .add_local_python_source("chatbot_api_deploy")
)

app = modal.App(APP_NAME)


@app.cls(
    image=image,
    gpu=GPU,
    secrets=[modal.Secret.from_name(SECRET_NAME)],
    scaledown_window=SCALEDOWN_WINDOW,
    startup_timeout=10 * MINUTES,
    timeout=10 * MINUTES,
    max_containers=1,
)
@modal.concurrent(max_inputs=8)
class OllamaServer:
    @modal.enter()
    def start(self) -> None:
        self.proc = subprocess.Popen(
            ["ollama", "serve"],
            env={**os.environ, "OLLAMA_HOST": f"127.0.0.1:{OLLAMA_PORT}"},
        )
        _wait_for_ollama(self.proc)
        # Load the weights onto the GPU now, so the first chat request does not pay for it.
        warmup = urllib.request.Request(
            f"http://127.0.0.1:{OLLAMA_PORT}/api/generate",
            data=f'{{"model": "{CHAT_MODEL}", "keep_alive": -1}}'.encode(),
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
        from chatbot_api_deploy.proxy import create_app

        return create_app(f"http://127.0.0.1:{OLLAMA_PORT}", os.environ["LLM_API_KEY"])
