"""Deterministic route metric calculation."""

from __future__ import annotations

from typing import Sequence

from nav_agent.geometry import min_clearance_to_obstacles, polyline_length
from nav_agent.state import Bounds, Obstacle, Point3D


def calculate_route_metrics(
    waypoints: Sequence[Point3D],
    obstacles: Sequence[Obstacle],
    bounds: Bounds | None = None,
) -> dict[str, float]:
    """Calculate length_m and min_clearance_m rounded to 3 decimal places."""
    length = polyline_length(waypoints)
    clearance = min_clearance_to_obstacles(waypoints, obstacles)
    if clearance == float("inf"):
        # No obstacles present; report clearance to scene bounds if available or large finite value.
        if bounds is not None:
            clearance = min(
                min(
                    pt[axis] - bounds.min[axis],
                    bounds.max[axis] - pt[axis],
                )
                for pt in waypoints
                for axis in range(3)
            )
            clearance = max(0.0, clearance)
        else:
            clearance = 999.0

    return {
        "length_m": round(float(length), 3),
        "min_clearance_m": round(float(clearance), 3),
    }
