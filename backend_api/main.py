"""FastAPI application exposing PathPilot AI over REST."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend_api.models import NavigateRequest, ResetSessionRequest
from backend_api.service import (
    get_scene_definition,
    get_session_state,
    list_scenes,
    reset_session,
    run_navigation,
)

app = FastAPI(
    title="PathPilot AI API",
    description="FastAPI REST layer over the deterministic PathPilot AI 3D Navigation Agent.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "*",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Health check endpoint."""
    return {"status": "ok", "service": "PathPilot AI FastAPI"}


@app.get("/api/scenes", response_model=list[str])
def api_list_scenes() -> list[str]:
    """Return available dataset scene filenames."""
    return list_scenes()


@app.get("/api/scenes/{scene_name}")
def api_get_scene(scene_name: str) -> dict[str, Any]:
    """Return full scene JSON (bounds, obstacles, start, goal) for 3D rendering."""
    return get_scene_definition(scene_name)


@app.post("/api/navigate")
def api_navigate(payload: NavigateRequest) -> dict[str, Any]:
    """Execute NavigationAgent and return the exact backend result JSON."""
    return run_navigation(
        scene=payload.scene,
        request_text=payload.request,
        session_id=payload.session_id,
        scene_data=payload.scene_data,
    )


@app.get("/api/session/{session_id}")
def api_get_session(session_id: str) -> dict[str, Any]:
    """Return current session constraints for 3D scene synchronization."""
    return get_session_state(session_id)


@app.post("/api/session/reset")
def api_reset_session(payload: ResetSessionRequest) -> dict[str, Any]:
    """Reset persisted session state."""
    return reset_session(payload.session_id)
