"""Deterministic route ranking and distinct-route selection."""

from __future__ import annotations

from functools import cmp_to_key
from typing import Sequence

from nav_agent.config import (
    DISTINCT_SAMPLE_STEP_M,
    DISTINCT_THRESHOLD_M,
    MAX_ROUTES,
    TIE_TOLERANCE_M,
)
from nav_agent.geometry import routes_are_distinct
from nav_agent.state import Preference, Route


def compare_routes(a: Route, b: Route, preference: Preference) -> int:
    """Compare two validated routes according to exact ranking and tie-breaking rules."""
    a_len = round(float(a.length_m or 0.0), 3)
    b_len = round(float(b.length_m or 0.0), 3)
    a_clr = round(float(a.min_clearance_m or 0.0), 3)
    b_clr = round(float(b.min_clearance_m or 0.0), 3)

    if preference == "clearance":
        # Descending min_clearance_m (within 0.001 m is a tie)
        if abs(a_clr - b_clr) > TIE_TOLERANCE_M + 1e-9:
            return -1 if a_clr > b_clr else 1
        # Tie-breaker 1: shorter length
        if abs(a_len - b_len) > 1e-9:
            return -1 if a_len < b_len else 1
    else:
        # Ascending length_m (within 0.001 m is a tie)
        if abs(a_len - b_len) > TIE_TOLERANCE_M + 1e-9:
            return -1 if a_len < b_len else 1
        # Tie-breaker 1: greater clearance
        if abs(a_clr - b_clr) > 1e-9:
            return -1 if a_clr > b_clr else 1

    # Tie-breaker 2: fewer waypoints
    if len(a.waypoints) != len(b.waypoints):
        return -1 if len(a.waypoints) < len(b.waypoints) else 1

    # Tie-breaker 3: lexicographic waypoint order
    if a.waypoints != b.waypoints:
        return -1 if a.waypoints < b.waypoints else 1

    return 0


def rank_valid_routes(
    routes: Sequence[Route],
    preference: Preference,
    max_routes: int = MAX_ROUTES,
    distinct_threshold_m: float = DISTINCT_THRESHOLD_M,
) -> list[Route]:
    """Filter to distinct valid routes, sort by preference, and assign ranks 1..N."""
    valid_only = [
        r.model_copy(deep=True)
        for r in routes
        if r.validation is not None and r.validation.status == "valid"
    ]
    if not valid_only:
        return []

    sorted_routes = sorted(
        valid_only,
        key=cmp_to_key(lambda x, y: compare_routes(x, y, preference)),
    )

    selected: list[Route] = []
    for candidate in sorted_routes:
        if all(
            routes_are_distinct(
                candidate.waypoints,
                chosen.waypoints,
                threshold_m=distinct_threshold_m,
                step_m=DISTINCT_SAMPLE_STEP_M,
            )
            for chosen in selected
        ):
            selected.append(candidate)
            if len(selected) >= max_routes:
                break

    for rank_idx, route in enumerate(selected, start=1):
        route.rank = rank_idx
        route.id = f"R{rank_idx}"

    return selected
