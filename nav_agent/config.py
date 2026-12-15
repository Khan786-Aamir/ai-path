"""Configuration management for PathPilot AI."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv

MAX_ATTEMPTS: int = 12
MAX_TOOL_RETRIES: int = 3
MAX_ROUTES: int = 3
MAX_WAYPOINTS: int = 30
DISTINCT_THRESHOLD_M: float = 1.5
DISTINCT_SAMPLE_STEP_M: float = 0.02
TOLERANCE_M: float = 1e-6
TIE_TOLERANCE_M: float = 0.001

LLMProvider = Literal["openai_compatible", "ollama", "stub"]

DEFAULT_SCHEMA_PATH = Path(__file__).resolve().parent.parent / "schema" / "result.schema.json"
DEFAULT_LOGS_DIR = Path(__file__).resolve().parent.parent / "logs"


@dataclass(frozen=True)
class Config:
    """Runtime configuration loaded from environment variables and .env."""

    llm_provider: str = "openai_compatible"
    llm_base_url: str = "https://api.groq.com/openai/v1"
    llm_model: str = "llama-3.3-70b-versatile"
    llm_api_key: str = ""
    llm_timeout_s: float = 60.0
    llm_max_retries: int = MAX_TOOL_RETRIES
    logs_dir: Path = DEFAULT_LOGS_DIR
    schema_path: Path = DEFAULT_SCHEMA_PATH


def load_config(env_path: str | Path | None = None) -> Config:
    """Load configuration from .env (if present) and environment variables."""
    if env_path is not None:
        load_dotenv(dotenv_path=env_path, override=False)
    else:
        load_dotenv(override=False)

    provider = os.getenv("LLM_PROVIDER", "openai_compatible").strip().lower()
    if provider == "ollama":
        default_url = "http://localhost:11434/v1"
        default_model = "llama3.1"
    else:
        default_url = "https://api.groq.com/openai/v1"
        default_model = "llama-3.3-70b-versatile"

    base_url = os.getenv("LLM_BASE_URL", default_url).strip() or default_url
    model = os.getenv("LLM_MODEL", default_model).strip() or default_model
    api_key = os.getenv("LLM_API_KEY", "").strip()

    try:
        timeout_s = float(os.getenv("LLM_TIMEOUT_S", "60.0"))
    except ValueError:
        timeout_s = 60.0

    logs_dir = Path(os.getenv("PATHPILOT_LOGS_DIR", str(DEFAULT_LOGS_DIR)))

    return Config(
        llm_provider=provider,
        llm_base_url=base_url,
        llm_model=model,
        llm_api_key=api_key,
        llm_timeout_s=timeout_s,
        llm_max_retries=MAX_TOOL_RETRIES,
        logs_dir=logs_dir,
        schema_path=DEFAULT_SCHEMA_PATH,
    )
