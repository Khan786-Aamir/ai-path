"""Tests for segment-level deterministic route validation."""

from __future__ import annotations

from nav_agent.state import Bounds, Constraints, Obstacle
from nav_agent.validator import validate_route_against_constraints


def _make_constraints() -> Constraints:
    return Constraints(
        scene_id="T",
        bounds=Bounds(min=(0.0, 0.0, 0.0), max=(10.0, 10.0, 10.0)),
        start=(1.0, 5.0, 2.0),
        goal=(9.0, 5.0, 2.0),
        max_altitude=9.0,
        max_distance=30.0,
        clearance=0.5,
        obstacles=[Obstacle(id="O1", min=(4.0, 3.0, 0.0), max=(6.0, 7.0, 5.0))],
        preference="shortest",
    )


def test_segment_collision_detected_even_when_waypoints_clear() -> None:
    c = _make_constraints()
    # Both waypoints are outside O1 by > 0.5m, yet the straight segment slices right through O1.
    res = validate_route_against_constraints([(1.0, 5.0, 2.0), (9.0, 5.0, 2.0)], c)
    assert res["status"] == "invalid"
    assert res["checks"]["obstacle_clearance"] is False
    assert "obstacle_clearance" in res["failed_checks"]


def test_exact_clearance_touching_is_valid() -> None:
    c = _make_constraints()
    # y = 7.5 is exactly 0.5 m from O1.max[y]=7.0
    res = validate_route_against_constraints(
        [(1.0, 5.0, 2.0), (3.4, 7.5, 2.0), (6.6, 7.5, 2.0), (9.0, 5.0, 2.0)],
        c,
    )
    assert res["status"] == "valid"
    assert res["min_clearance_m"] == 0.5


def test_bounds_altitude_distance_and_max_waypoints() -> None:
    c = _make_constraints()

    # Altitude violation
    alt_bad = validate_route_against_constraints([(1.0, 5.0, 2.0), (5.0, 8.0, 9.5), (9.0, 5.0, 2.0)], c)
    assert alt_bad["status"] == "invalid"
    assert alt_bad["checks"]["altitude"] is False

    # Bounds violation
    bnd_bad = validate_route_against_constraints([(1.0, 5.0, 2.0), (5.0, 10.2, 2.0), (9.0, 5.0, 2.0)], c)
    assert bnd_bad["status"] == "invalid"
    assert bnd_bad["checks"]["bounds"] is False

    # Distance violation
    c_short = c.model_copy(update={"max_distance": 9.0})
    dist_bad = validate_route_against_constraints(
        [(1.0, 5.0, 2.0), (3.4, 7.6, 2.0), (6.6, 7.6, 2.0), (9.0, 5.0, 2.0)],
        c_short,
    )
    assert dist_bad["status"] == "invalid"
    assert dist_bad["checks"]["distance"] is False

    # >30 waypoints violation
    many_pts = [(1.0 + (8.0 * i) / 30.0, 8.0, 2.0) for i in range(31)]
    many_pts[0] = (1.0, 5.0, 2.0)
    many_pts[-1] = (9.0, 5.0, 2.0)
    wp_bad = validate_route_against_constraints(many_pts, c)
    assert wp_bad["status"] == "invalid"
