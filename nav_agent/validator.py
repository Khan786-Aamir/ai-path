"""Deterministic route validation against all scene constraints."""

from __future__ import annotations

import math
from typing import Any, Sequence

from nav_agent.config import MAX_WAYPOINTS, TOLERANCE_M
from nav_agent.geometry import (
    min_clearance_to_obstacles,
    point_in_bounds,
    points_close,
    polyline_length,
)
from nav_agent.metrics import calculate_route_metrics
from nav_agent.state import Constraints, Point3D


def validate_route_against_constraints(
    waypoints: Sequence[Point3D],
    constraints: Constraints,
    tol: float = TOLERANCE_M,
) -> dict[str, Any]:
    """Validate an entire 3D polyline route (all segments) against constraints."""
    errors: list[str] = []

    if len(waypoints) < 2:
        errors.append("route must contain at least 2 waypoints")
    if len(waypoints) > MAX_WAYPOINTS:
        errors.append(f"route has {len(waypoints)} waypoints, exceeding maximum of {MAX_WAYPOINTS}")

    finite_ok = True
    for idx, pt in enumerate(waypoints):
        if len(pt) != 3 or not all(isinstance(c, (int, float)) and math.isfinite(float(c)) for c in pt):
            finite_ok = False
            errors.append(f"waypoint {idx} is invalid or non-finite")

    if not finite_ok or len(waypoints) < 2:
        return {
            "status": "invalid",
            "checks": {
                "obstacle_clearance": False,
                "bounds": False,
                "altitude": False,
                "distance": False,
            },
            "failed_checks": ["bounds"],
            "errors": errors,
            "length_m": 0.0,
            "min_clearance_m": 0.0,
        }

    if not points_close(waypoints[0], constraints.start, tol=tol):
        errors.append(f"first waypoint {waypoints[0]} does not match start {constraints.start}")
    if not points_close(waypoints[-1], constraints.goal, tol=tol):
        errors.append(f"last waypoint {waypoints[-1]} does not match goal {constraints.goal}")

    bounds_ok = all(point_in_bounds(pt, constraints.bounds, tol=tol) for pt in waypoints)
    altitude_ok = all(pt[2] <= constraints.max_altitude + tol for pt in waypoints)

    raw_length = polyline_length(waypoints)
    distance_ok = raw_length <= constraints.max_distance + tol

    raw_clearance = min_clearance_to_obstacles(waypoints, constraints.obstacles)
    clearance_ok = raw_clearance >= constraints.clearance - tol

    structure_ok = len(errors) == 0

    failed_checks: list[str] = []
    if not clearance_ok:
        failed_checks.append("obstacle_clearance")
    if not bounds_ok:
        failed_checks.append("bounds")
    if not altitude_ok:
        failed_checks.append("altitude")
    if not distance_ok:
        failed_checks.append("distance")

    if not structure_ok and not failed_checks:
        # Structure errors (e.g., >30 waypoints or wrong start/goal) must mark route invalid.
        failed_checks.append("bounds")
        bounds_ok = False

    is_valid = structure_ok and bounds_ok and altitude_ok and distance_ok and clearance_ok
    metrics = calculate_route_metrics(waypoints, constraints.obstacles, bounds=constraints.bounds)

    return {
        "status": "valid" if is_valid else "invalid",
        "checks": {
            "obstacle_clearance": bool(clearance_ok),
            "bounds": bool(bounds_ok),
            "altitude": bool(altitude_ok),
            "distance": bool(distance_ok),
        },
        "failed_checks": failed_checks,
        "errors": errors,
        "length_m": metrics["length_m"],
        "min_clearance_m": metrics["min_clearance_m"],
    }


def segment_is_valid(p0: Point3D, p1: Point3D, constraints: Constraints, tol: float = TOLERANCE_M) -> bool:
    """Fast exact check whether single straight segment [p0, p1] satisfies bounds, altitude, and clearance."""
    if not point_in_bounds(p0, constraints.bounds, tol=tol) or not point_in_bounds(p1, constraints.bounds, tol=tol):
        return False
    if p0[2] > constraints.max_altitude + tol or p1[2] > constraints.max_altitude + tol:
        return False
    if min_clearance_to_obstacles((p0, p1), constraints.obstacles) < constraints.clearance - tol:
        return False
    return True
