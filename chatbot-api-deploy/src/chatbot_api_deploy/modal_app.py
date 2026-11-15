"""Modal app: Ollama on a GPU behind a Bearer-key HTTPS endpoint (detailed-spec 9.4.2).

Deploy:  uv run modal deploy src/chatbot_api_deploy/modal_app.py
The printed URL goes into LLM_BASE_URL of the Assistant Gateway, and the key
stored in the Modal secret goes into LLM_API_KEY.
"""

from __future__ import annotations

import os
import subprocess
import time
import urllib.error
import urllib.request

import modal

APP_NAME = "repair-assistant-llm"
SECRET_NAME = "repair-assistant-llm-key"  # must contain LLM_API_KEY
CHAT_MODEL = os.environ.get("CHAT_MODEL", "qwen3:8b")
GPU = os.environ.get("MODAL_GPU", "T4")
OLLAMA_PORT = 11434
MINUTES = 60

# Keep the container warm long enough for one conversation, then let Modal scale to zero.
SCALEDOWN_WINDOW = 10 * MINUTES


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
    .env({"CHAT_MODEL": CHAT_MODEL, "OLLAMA_KEEP_ALIVE": "-1"})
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
