"""Service layer delegating strictly to the existing nav_agent.NavigationAgent."""

from __future__ import annotations

import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from nav_agent.agent import NavigationAgent
from nav_agent.config import Config, load_config
from nav_agent.session import load_session

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATASETS_DIR = PROJECT_ROOT / "datasets"
SESSIONS_DIR = Path(__file__).resolve().parent / ".sessions"


def _safe_scene_filename(name: str) -> str:
    cleaned = Path(name.strip()).name
    if not cleaned.endswith(".json"):
        cleaned = f"{cleaned}.json"
    return cleaned


def _safe_session_path(session_id: str) -> Path:
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "_", session_id.strip()) or "default"
    SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    return SESSIONS_DIR / f"{safe_id}.json"


def _resolve_runtime_config() -> Config:
    """Load existing backend config; fallback to offline stub if no API key/provider is set."""
    cfg = load_config(PROJECT_ROOT / ".env" if (PROJECT_ROOT / ".env").is_file() else None)
    if (
        cfg.llm_provider == "openai_compatible"
        and not cfg.llm_api_key
        and not os.getenv("LLM_PROVIDER")
    ):
        return Config(
            llm_provider="stub",
            llm_base_url=cfg.llm_base_url,
            llm_model=cfg.llm_model,
            llm_api_key="",
            llm_timeout_s=cfg.llm_timeout_s,
            llm_max_retries=cfg.llm_max_retries,
            logs_dir=cfg.logs_dir,
            schema_path=cfg.schema_path,
        )
    return cfg


def list_scenes() -> list[str]:
    """List available dataset JSON filenames in datasets/."""
    if not DATASETS_DIR.is_dir():
        return []
    return sorted(p.name for p in DATASETS_DIR.glob("*.json") if p.is_file())


def get_scene_definition(scene_name: str) -> dict[str, Any]:
    """Read and return a dataset scene JSON for 3D viewport rendering."""
    filename = _safe_scene_filename(scene_name)
    target = (DATASETS_DIR / filename).resolve()
    if target.parent != DATASETS_DIR.resolve() or not target.is_file():
        raise HTTPException(status_code=404, detail=f"Scene '{scene_name}' not found")
    return json.loads(target.read_text(encoding="utf-8"))


def get_session_state(session_id: str) -> dict[str, Any]:
    """Return active constraints and history for a session if it exists."""
    path = _safe_session_path(session_id)
    if not path.is_file():
        return {"exists": False, "session_id": session_id}
    data = load_session(path)
    return {
        "exists": True,
        "session_id": session_id,
        "constraints": data.constraints.model_dump(),
        "previous_requests": data.previous_requests,
    }


def reset_session(session_id: str) -> dict[str, Any]:
    """Delete persisted session file for the given session_id."""
    path = _safe_session_path(session_id)
    removed = False
    if path.is_file():
        path.unlink()
        removed = True
    return {"reset": True, "removed": removed, "session_id": session_id}


def run_navigation(
    *,
    scene: str,
    request_text: str,
    session_id: str | None = None,
    scene_data: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Invoke the untouched NavigationAgent with either a dataset scene or uploaded JSON."""
    config = _resolve_runtime_config()
    agent = NavigationAgent(config=config)
    session_path = _safe_session_path(session_id) if session_id else None

    if scene_data is not None:
        with tempfile.NamedTemporaryFile(
            mode="w",
            suffix=".json",
            dir=str(DATASETS_DIR),
            delete=False,
            encoding="utf-8",
        ) as tmp:
            json.dump(scene_data, tmp)
            tmp_path = Path(tmp.name)
        try:
            return agent.run(
                scene_path=tmp_path,
                request=request_text,
                session_path=session_path,
            )
        finally:
            if tmp_path.exists():
                tmp_path.unlink()

    filename = _safe_scene_filename(scene)
    scene_path = (DATASETS_DIR / filename).resolve()
    if scene_path.parent != DATASETS_DIR.resolve():
        raise HTTPException(status_code=400, detail="Invalid scene path")

    return agent.run(
        scene_path=scene_path,
        request=request_text,
        session_path=session_path,
    )
