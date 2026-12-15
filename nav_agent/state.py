"""Pydantic data models for scene, constraints, routes, and agent state."""

from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Point3D = tuple[float, float, float]
Preference = Literal["shortest", "clearance"]


def _validate_point3d(value: Any, label: str = "point") -> Point3D:
    """Validate that a value is a finite 3D coordinate tuple."""
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        raise ValueError(f"{label} must be a 3-element coordinate list [x, y, z]")
    coords: list[float] = []
    for idx, item in enumerate(value):
        if isinstance(item, bool) or not isinstance(item, (int, float)):
            raise ValueError(f"{label}[{idx}] must be a number")
        fval = float(item)
        if not math.isfinite(fval):
            raise ValueError(f"{label}[{idx}] must be finite")
        coords.append(fval)
    return (coords[0], coords[1], coords[2])


class Bounds(BaseModel):
    """Axis-aligned 3D operating bounds (inclusive)."""

    model_config = ConfigDict(extra="forbid")

    min: Point3D
    max: Point3D

    @field_validator("min", "max", mode="before")
    @classmethod
    def _check_point(cls, value: Any) -> Point3D:
        return _validate_point3d(value, "bounds")

    @model_validator(mode="after")
    def _check_order(self) -> Bounds:
        for axis, name in enumerate(("x", "y", "z")):
            if self.min[axis] > self.max[axis]:
                raise ValueError(f"bounds.min[{name}] ({self.min[axis]}) > bounds.max[{name}] ({self.max[axis]})")
        return self


class Obstacle(BaseModel):
    """Axis-aligned bounding box obstacle."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1)
    min: Point3D
    max: Point3D

    @field_validator("min", "max", mode="before")
    @classmethod
    def _check_point(cls, value: Any) -> Point3D:
        return _validate_point3d(value, "obstacle")

    @model_validator(mode="after")
    def _check_order(self) -> Obstacle:
        for axis, name in enumerate(("x", "y", "z")):
            if self.min[axis] > self.max[axis]:
                raise ValueError(
                    f"obstacle '{self.id}' min[{name}] ({self.min[axis]}) > max[{name}] ({self.max[axis]})"
                )
        return self


class Scene(BaseModel):
    """Input scene definition loaded from JSON."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1)
    bounds: Bounds
    start: Point3D
    goal: Point3D
    max_altitude: float
    max_distance: float = Field(gt=0)
    clearance: float = Field(ge=0)
    obstacles: list[Obstacle]
    preference: Preference = "shortest"

    @field_validator("start", "goal", mode="before")
    @classmethod
    def _check_point(cls, value: Any) -> Point3D:
        return _validate_point3d(value, "coordinate")

    @field_validator("max_altitude", "max_distance", "clearance", mode="before")
    @classmethod
    def _check_finite_number(cls, value: Any) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError("numeric constraint must be a number")
        fval = float(value)
        if not math.isfinite(fval):
            raise ValueError("numeric constraint must be finite")
        return fval

    def to_constraints(self) -> Constraints:
        """Convert this Scene into mutable planning Constraints."""
        return Constraints(
            scene_id=self.id,
            bounds=self.bounds.model_copy(deep=True),
            start=self.start,
            goal=self.goal,
            max_altitude=self.max_altitude,
            max_distance=self.max_distance,
            clearance=self.clearance,
            obstacles=[obs.model_copy(deep=True) for obs in self.obstacles],
            preference=self.preference,
        )


class Constraints(BaseModel):
    """Active navigation constraints maintained across a session."""

    scene_id: str = Field(min_length=1)
    bounds: Bounds
    start: Point3D
    goal: Point3D
    max_altitude: float
    max_distance: float = Field(gt=0)
    clearance: float = Field(ge=0)
    obstacles: list[Obstacle]
    preference: Preference = "shortest"

    @field_validator("start", "goal", mode="before")
    @classmethod
    def _check_point(cls, value: Any) -> Point3D:
        return _validate_point3d(value, "coordinate")

    def to_constraints_applied_dict(self) -> dict[str, Any]:
        """Serialize constraints into the schema's constraints_applied shape."""
        return {
            "start": [float(c) for c in self.start],
            "goal": [float(c) for c in self.goal],
            "max_altitude": float(self.max_altitude),
            "max_distance": float(self.max_distance),
            "clearance": float(self.clearance),
            "obstacle_ids": [obs.id for obs in self.obstacles],
        }


class ValidationChecks(BaseModel):
    """Boolean validation results for a route."""

    obstacle_clearance: bool
    bounds: bool
    altitude: bool
    distance: bool


class RouteValidation(BaseModel):
    """Validation status and detailed checks."""

    status: Literal["valid", "invalid"]
    checks: ValidationChecks


class Route(BaseModel):
    """Candidate or validated 3D route."""

    id: str = Field(min_length=1)
    waypoints: list[Point3D]
    length_m: float | None = None
    min_clearance_m: float | None = None
    rank: int | None = None
    validation: RouteValidation | None = None
    strategy: str = "unknown"

    @field_validator("waypoints", mode="before")
    @classmethod
    def _check_waypoints(cls, value: Any) -> list[Point3D]:
        if not isinstance(value, (list, tuple)) or len(value) < 2:
            raise ValueError("route must have at least 2 waypoints")
        return [_validate_point3d(pt, f"waypoints[{i}]") for i, pt in enumerate(value)]

    def to_result_dict(self) -> dict[str, Any]:
        """Serialize a validated, ranked route for result.json."""
        if self.validation is None or self.validation.status != "valid":
            raise ValueError(f"Cannot serialize unvalidated route '{self.id}' into valid routes")
        if self.rank is None or self.length_m is None or self.min_clearance_m is None:
            raise ValueError(f"Route '{self.id}' missing rank or metrics")
        return {
            "id": self.id,
            "rank": self.rank,
            "waypoints": [[round(float(c), 4) for c in pt] for pt in self.waypoints],
            "length_m": round(float(self.length_m), 3),
            "min_clearance_m": round(float(self.min_clearance_m), 3),
            "validation": {
                "status": "valid",
                "checks": self.validation.checks.model_dump(),
            },
        }


class RejectedRoute(BaseModel):
    """Candidate route rejected by the deterministic validator."""

    id: str | None = None
    waypoints: list[Point3D]
    failed_checks: list[Literal["obstacle_clearance", "bounds", "altitude", "distance"]] = Field(min_length=1)

    def to_result_dict(self) -> dict[str, Any]:
        """Serialize a rejected route for result.json."""
        payload: dict[str, Any] = {
            "waypoints": [[round(float(c), 4) for c in pt] for pt in self.waypoints],
            "failed_checks": list(self.failed_checks),
        }
        if self.id:
            payload["id"] = self.id
        return payload


class Shortfall(BaseModel):
    """Explanation when fewer than 3 valid distinct routes are found."""

    kind: Literal["proven", "budget_exhausted"]
    code: Literal[
        "WALL_SEPARATES_START_GOAL",
        "START_OR_GOAL_INVALID",
        "DISTANCE_LIMIT",
        "FEWER_DISTINCT_ROUTES_EXIST",
        "SEARCH_BUDGET_EXHAUSTED",
        "OTHER",
    ]
    reason: str = Field(min_length=10)


class ErrorInfo(BaseModel):
    """Structured error object for error results."""

    code: Literal["MALFORMED_INPUT", "TOOL_FAILURE", "LLM_FAILURE", "OTHER"]
    message: str = Field(min_length=1)


class AgentState(BaseModel):
    """Mutable state tracked across one planning request."""

    scene_dir: str
    request: str
    constraints: Constraints
    pending_candidates: dict[str, Route] = Field(default_factory=dict)
    valid_routes: list[Route] = Field(default_factory=list)
    rejected_routes: list[RejectedRoute] = Field(default_factory=list)
    ranked_routes: list[Route] = Field(default_factory=list)
    recommended_route_id: str | None = None
    attempts: int = 0
    max_attempts: int = 12
    tool_retries: int = 0
    feasibility_checked: bool = False
    feasibility_result: dict[str, Any] | None = None
    shortfall: Shortfall | None = None
    next_route_seq: int = 1
    next_rejected_seq: int = 1
    strategies_tried: list[str] = Field(default_factory=list)
