"""Tests for 3D geometry primitives and distinctness checks."""

from __future__ import annotations

import math

from nav_agent.geometry import (
    distance_point_to_box,
    distance_segment_to_box,
    min_clearance_to_obstacles,
    polyline_length,
    routes_are_distinct,
)
from nav_agent.state import Obstacle


def test_point_and_segment_to_box_exact() -> None:
    box_min = (4.0, 3.0, 0.0)
    box_max = (6.0, 7.0, 5.0)

    assert distance_point_to_box((5.0, 5.0, 2.0), box_min, box_max) == 0.0
    assert math.isclose(distance_point_to_box((3.0, 5.0, 2.0), box_min, box_max), 1.0, abs_tol=1e-9)

    # Diagonal segment passing straight through box -> distance 0
    assert distance_segment_to_box((1.0, 5.0, 2.0), (9.0, 5.0, 2.0), box_min, box_max) == 0.0

    # Segment passing over +y side at y=7.6 -> exact clearance 0.6
    assert math.isclose(
        distance_segment_to_box((3.4, 7.6, 2.0), (6.6, 7.6, 2.0), box_min, box_max),
        0.6,
        abs_tol=1e-9,
    )

    # Corner grazing segment whose endpoints are far, closest point lies on segment interior
    # Segment from (2, 7.5, 2) to (4.5, 10, 2): line is y - x = 5.5 -> closest to corner (4, 7, 2) is (3.5, 7.5, 2)?
    # Actually at (3.25, 8.75) wait: dx = 2.5, dy = 2.5, t where perp to (4,7): (2+2.5t - 4) + (7.5+2.5t - 7) = 0 -> 5t - 1.5 = 0 -> t=0.3
    # Point at t=0.3 is (2.75, 8.25, 2), distance to (4, 7, 2) is sqrt(1.25^2 + 1.25^2) = 1.76776695
    d_corner = distance_segment_to_box((2.0, 7.5, 2.0), (4.5, 10.0, 2.0), box_min, box_max)
    assert math.isclose(d_corner, math.sqrt(1.25**2 + 1.25**2), abs_tol=1e-7)


def test_sample_metrics_match_example() -> None:
    obs = [Obstacle(id="O1", min=(4.0, 3.0, 0.0), max=(6.0, 7.0, 5.0))]
    r1 = [(1.0, 5.0, 2.0), (3.4, 7.6, 2.0), (6.6, 7.6, 2.0), (9.0, 5.0, 2.0)]
    assert round(polyline_length(r1), 3) == 10.277
    assert round(min_clearance_to_obstacles(r1, obs), 3) == 0.6


def test_distinctness_threshold_and_wiggle_rejection() -> None:
    base = [(1.0, 5.0, 2.0), (3.4, 7.6, 2.0), (6.6, 7.6, 2.0), (9.0, 5.0, 2.0)]
    wiggle = [(1.0, 5.0, 2.0), (3.4, 8.2, 2.0), (6.6, 8.2, 2.0), (9.0, 5.0, 2.0)]
    far_route = [(1.0, 5.0, 2.0), (3.4, 2.2, 2.0), (6.6, 2.2, 2.0), (9.0, 5.0, 2.0)]

    assert not routes_are_distinct(base, wiggle, threshold_m=1.5)
    assert routes_are_distinct(base, far_route, threshold_m=1.5)
