"""Pydantic schemas for the FastAPI REST endpoints."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class NavigateRequest(BaseModel):
    """Request payload for POST /api/navigate."""

    scene: str = Field(
        default="case_a.json",
        description="Scene filename in datasets/ (e.g. 'case_a.json') or label when scene_data is provided.",
    )
    request: str = Field(
        min_length=1,
        description="Natural-language navigation prompt.",
    )
    session_id: str | None = Field(
        default=None,
        description="Optional session ID to persist constraints and replan across requests.",
    )
    scene_data: dict[str, Any] | None = Field(
        default=None,
        description="Optional inline scene JSON uploaded by the user.",
    )


class ResetSessionRequest(BaseModel):
    """Request payload for POST /api/session/reset."""

    session_id: str = Field(min_length=1)
