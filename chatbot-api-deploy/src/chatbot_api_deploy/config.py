"""config.json of the Modal app: every key required, no defaults in code; all problems reported at once.

An env var overrides a key when set, named after it in UPPER_SNAKE_CASE (chatModel -> CHAT_MODEL)."""

from __future__ import annotations

import re
import sys
import unicodedata
from collections.abc import Mapping

KEYS = {"chatModel": str, "gpu": str, "scaledownWindowMinutes": int}


class ConfigError(Exception):
    def __init__(self, problems: list[str]) -> None:
        super().__init__("; ".join(problems))
        self.problems = problems


def env_name(key: str) -> str:
    return re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", key).upper()


def load_config(raw: object, name: str = "config.json", env: Mapping[str, str] | None = None) -> dict:
    env = {} if env is None else env
    if raw is None and not all(env_name(key) in env for key in KEYS):
        raise ConfigError([f"không tìm thấy {name} cạnh pyproject.toml"])
    if raw is not None and not isinstance(raw, dict):
        raise ConfigError([f"{name} phải là object"])
    raw = dict(raw or {})
    for key, kind in KEYS.items():
        value = env.get(env_name(key))
        if value is not None:
            raw[key] = int(value) if kind is int and value.strip().isdigit() else value
    problems = [f'{name}: khóa lạ "{key}"' for key in raw if key not in KEYS]
    for key, kind in KEYS.items():
        value = raw.get(key)
        if value is None:
            problems.append(f'{name}: thiếu "{key}"')
        elif kind is str and (not isinstance(value, str) or not value.strip()):
            problems.append(f'{name}: "{key}" phải là chuỗi không rỗng')
        elif kind is int and (isinstance(value, bool) or not isinstance(value, int) or value <= 0):
            problems.append(f'{name}: "{key}" phải là số nguyên > 0')
    if problems:
        raise ConfigError(problems)
    return dict(raw)


def _width(text: str) -> int:
    return len(unicodedata.normalize("NFC", text))


def format_config_error(title: str, problems: list[str], hint: str, color: bool | None = None) -> str:
    """A boxed, red message: short, and impossible to miss among the Modal CLI output."""
    lines = [f"✖  {title}", "", *[f"   • {problem}" for problem in problems], "", f"   {hint}"]
    inner = max(map(_width, lines)) + 2
    rows = [f"┃ {line}{' ' * (inner - _width(line) - 1)}┃" for line in lines]
    box = "\n".join([f"┏{'━' * inner}┓", *rows, f"┗{'━' * inner}┛"])
    color = sys.stderr.isatty() if color is None else color
    return f"\x1b[1;31m{box}\x1b[0m" if color else box
