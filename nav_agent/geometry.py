"""Deterministic 3D geometry primitives for autonomous navigation."""

from __future__ import annotations

import math
from typing import Sequence

from nav_agent.config import DISTINCT_SAMPLE_STEP_M, DISTINCT_THRESHOLD_M, TOLERANCE_M
from nav_agent.state import Bounds, Obstacle, Point3D


def distance_point_to_point(a: Point3D, b: Point3D) -> float:
    """Return Euclidean distance between two 3D points."""
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)


def points_close(a: Point3D, b: Point3D, tol: float = TOLERANCE_M) -> bool:
    """Return True if two 3D points are within Euclidean tolerance."""
    return distance_point_to_point(a, b) <= tol


def polyline_length(waypoints: Sequence[Point3D]) -> float:
    """Return total Euclidean length of a polyline defined by consecutive waypoints."""
    if len(waypoints) < 2:
        return 0.0
    return sum(distance_point_to_point(waypoints[i], waypoints[i + 1]) for i in range(len(waypoints) - 1))


def distance_point_to_box(point: Point3D, box_min: Point3D, box_max: Point3D) -> float:
    """Return Euclidean distance from a 3D point to an axis-aligned box (0 if inside)."""
    dx = max(0.0, box_min[0] - point[0], point[0] - box_max[0])
    dy = max(0.0, box_min[1] - point[1], point[1] - box_max[1])
    dz = max(0.0, box_min[2] - point[2], point[2] - box_max[2])
    return math.sqrt(dx * dx + dy * dy + dz * dz)


def distance_segment_to_box(p0: Point3D, p1: Point3D, box_min: Point3D, box_max: Point3D) -> float:
    """Return exact minimum Euclidean distance from segment [p0, p1] to an axis-aligned box."""
    d = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
    if abs(d[0]) <= 1e-12 and abs(d[1]) <= 1e-12 and abs(d[2]) <= 1e-12:
        return distance_point_to_box(p0, box_min, box_max)

    breakpoints = [0.0, 1.0]
    for axis in range(3):
        if abs(d[axis]) > 1e-12:
            for bound in (box_min[axis], box_max[axis]):
                t = (bound - p0[axis]) / d[axis]
                if 0.0 < t < 1.0:
                    breakpoints.append(t)

    breakpoints.sort()
    deduped: list[float] = [breakpoints[0]]
    for t in breakpoints[1:]:
        if t - deduped[-1] > 1e-12:
            deduped.append(t)

    min_sq = float("inf")
    for idx in range(len(deduped) - 1):
        t_start = deduped[idx]
        t_end = deduped[idx + 1]
        t_mid = 0.5 * (t_start + t_end)

        a_coef = 0.0
        b_coef = 0.0
        c_coef = 0.0

        for axis in range(3):
            p_mid = p0[axis] + t_mid * d[axis]
            if p_mid < box_min[axis]:
                c_i = box_min[axis] - p0[axis]
                m_i = -d[axis]
            elif p_mid > box_max[axis]:
                c_i = p0[axis] - box_max[axis]
                m_i = d[axis]
            else:
                c_i = 0.0
                m_i = 0.0
            a_coef += m_i * m_i
            b_coef += 2.0 * c_i * m_i
            c_coef += c_i * c_i

        candidates = [t_start, t_end]
        if a_coef > 1e-15:
            t_star = -b_coef / (2.0 * a_coef)
            if t_start < t_star < t_end:
                candidates.append(t_star)

        for t_val in candidates:
            val_sq = a_coef * t_val * t_val + b_coef * t_val + c_coef
            if val_sq < min_sq:
                min_sq = val_sq

    return math.sqrt(max(0.0, min_sq))


def min_clearance_to_obstacles(waypoints: Sequence[Point3D], obstacles: Sequence[Obstacle]) -> float:
    """Return exact minimum Euclidean distance from any route segment to any obstacle box."""
    if not obstacles:
        return float("inf")
    if len(waypoints) == 1:
        return min(distance_point_to_box(waypoints[0], obs.min, obs.max) for obs in obstacles)

    min_dist = float("inf")
    for idx in range(len(waypoints) - 1):
        p0, p1 = waypoints[idx], waypoints[idx + 1]
        for obs in obstacles:
            dist = distance_segment_to_box(p0, p1, obs.min, obs.max)
            if dist < min_dist:
                min_dist = dist
                if min_dist == 0.0:
                    return 0.0
    return min_dist


def point_in_bounds(point: Point3D, bounds: Bounds, tol: float = TOLERANCE_M) -> bool:
    """Return True if point is inside inclusive 3D bounds within tolerance."""
    return all(bounds.min[i] - tol <= point[i] <= bounds.max[i] + tol for i in range(3))


def segment_in_bounds(p0: Point3D, p1: Point3D, bounds: Bounds, tol: float = TOLERANCE_M) -> bool:
    """Return True if every point of straight segment [p0, p1] is inside convex bounds."""
    return point_in_bounds(p0, bounds, tol) and point_in_bounds(p1, bounds, tol)


def sample_route_points(waypoints: Sequence[Point3D], step_m: float = DISTINCT_SAMPLE_STEP_M) -> list[Point3D]:
    """Sample points along a polyline at intervals of at most step_m, preserving vertices."""
    if not waypoints:
        return []
    if len(waypoints) == 1:
        return [waypoints[0]]

    samples: list[Point3D] = [waypoints[0]]
    for idx in range(len(waypoints) - 1):
        p0 = waypoints[idx]
        p1 = waypoints[idx + 1]
        seg_len = distance_point_to_point(p0, p1)
        if seg_len <= 1e-12:
            continue
        num_steps = max(1, math.ceil(seg_len / step_m))
        for step in range(1, num_steps + 1):
            t = step / num_steps
            samples.append(
                (
                    p0[0] + t * (p1[0] - p0[0]),
                    p0[1] + t * (p1[1] - p0[1]),
                    p0[2] + t * (p1[2] - p0[2]),
                )
            )
    return samples


def _exists_far_point(source: Sequence[Point3D], target: Sequence[Point3D], threshold_m: float) -> bool:
    """Return True if some point in source is >= threshold_m from every point in target."""
    if not source or not target:
        return bool(source or target)

    thresh_sq = (threshold_m - 1e-9) ** 2
    n = len(source)
    # Probe middle and well-spaced points first for fast early exit on distinct routes.
    order = [n // 2, n // 4, (3 * n) // 4]
    seen = set(order)
    order.extend(i for i in range(n) if i not in seen)

    for idx in order:
        if not (0 <= idx < n):
            continue
        px, py, pz = source[idx]
        too_close = False
        for qx, qy, qz in target:
            dx = px - qx
            dy = py - qy
            dz = pz - qz
            if dx * dx + dy * dy + dz * dz < thresh_sq:
                too_close = True
                break
        if not too_close:
            return True
    return False


def directed_hausdorff(points_a: Sequence[Point3D], points_b: Sequence[Point3D]) -> float:
    """Return max_{a in points_a} min_{b in points_b} ||a - b||_2."""
    if not points_a or not points_b:
        return float("inf")
    max_min_sq = 0.0
    for ax, ay, az in points_a:
        min_sq = float("inf")
        for bx, by, bz in points_b:
            dx = ax - bx
            dy = ay - by
            dz = az - bz
            d_sq = dx * dx + dy * dy + dz * dz
            if d_sq < min_sq:
                min_sq = d_sq
        if min_sq > max_min_sq:
            max_min_sq = min_sq
    return math.sqrt(max_min_sq)


def routes_are_distinct(
    waypoints_a: Sequence[Point3D],
    waypoints_b: Sequence[Point3D],
    threshold_m: float = DISTINCT_THRESHOLD_M,
    step_m: float = DISTINCT_SAMPLE_STEP_M,
) -> bool:
    """Check whether two routes are distinct (>= threshold_m apart in either direction)."""
    samples_a = sample_route_points(waypoints_a, step_m=step_m)
    samples_b = sample_route_points(waypoints_b, step_m=step_m)
    return _exists_far_point(samples_a, samples_b, threshold_m) or _exists_far_point(
        samples_b, samples_a, threshold_m
    )
