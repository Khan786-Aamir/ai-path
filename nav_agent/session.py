"""Session persistence across multiple CLI requests (--session)."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from nav_agent.state import AgentState, Constraints


class SessionData(BaseModel):
    """Persistent state saved between --session invocations."""

    constraints: Constraints
    previous_requests: list[dict[str, Any]] = Field(default_factory=list)
    attempted_routes: list[dict[str, Any]] = Field(default_factory=list)


def load_session(session_path: str | Path) -> SessionData:
    """Load and validate an existing session JSON file."""
    path = Path(session_path)
    raw = json.loads(path.read_text(encoding="utf-8"))
    return SessionData.model_validate(raw)


def save_session(
    session_path: str | Path,
    state: AgentState,
    status: str,
    existing: SessionData | None = None,
) -> SessionData:
    """Persist updated constraints, request history, and attempted routes to session JSON."""
    path = Path(session_path)
    path.parent.mkdir(parents=True, exist_ok=True)

    prev_requests = list(existing.previous_requests) if existing else []
    prev_requests.append(
        {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "scene_id": state.constraints.scene_id,
            "request": state.request,
            "preference": state.constraints.preference,
            "status": status,
            "recommended_route_id": state.recommended_route_id,
        }
    )

    attempted = list(existing.attempted_routes) if existing else []
    for route in state.valid_routes:
        attempted.append(
            {
                "id": route.id,
                "status": "valid",
                "waypoints": [list(pt) for pt in route.waypoints],
                "length_m": route.length_m,
                "min_clearance_m": route.min_clearance_m,
            }
        )
    for rej in state.rejected_routes:
        attempted.append(
            {
                "id": rej.id,
                "status": "rejected",
                "waypoints": [list(pt) for pt in rej.waypoints],
                "failed_checks": list(rej.failed_checks),
            }
        )

    session_data = SessionData(
        constraints=state.constraints.model_copy(deep=True),
        previous_requests=prev_requests,
        attempted_routes=attempted,
    )
    path.write_text(session_data.model_dump_json(indent=2), encoding="utf-8")
    return session_data
