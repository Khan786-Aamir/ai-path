"""Mathematical feasibility analysis and infeasibility prover."""

from __future__ import annotations

import math
from collections import deque
from typing import Any

from nav_agent.config import TOLERANCE_M
from nav_agent.geometry import distance_point_to_box, distance_point_to_point, point_in_bounds
from nav_agent.state import Constraints, Obstacle, Point3D


def _rect_union_covers_box(
    rects: list[tuple[float, float, float, float]],
    target_u_min: float,
    target_u_max: float,
    target_v_min: float,
    target_v_max: float,
) -> bool:
    """Return True if the union of 2D axis-aligned rectangles covers [u_min, u_max] x [v_min, v_max]."""
    if target_u_max <= target_u_min or target_v_max <= target_v_min:
        return True
    if not rects:
        return False

    clipped: list[tuple[float, float, float, float]] = []
    u_coords = [target_u_min, target_u_max]
    for u0, u1, v0, v1 in rects:
        cu0 = max(u0, target_u_min)
        cu1 = min(u1, target_u_max)
        cv0 = max(v0, target_v_min)
        cv1 = min(v1, target_v_max)
        if cu1 > cu0 + 1e-9 and cv1 > cv0 + 1e-9:
            clipped.append((cu0, cu1, cv0, cv1))
            u_coords.extend([cu0, cu1])

    if not clipped:
        return False

    u_coords = sorted(set(u_coords))
    for idx in range(len(u_coords) - 1):
        u_a, u_b = u_coords[idx], u_coords[idx + 1]
        if u_b - u_a <= 1e-9:
            continue
        u_mid = 0.5 * (u_a + u_b)
        v_intervals = sorted((v0, v1) for u0, u1, v0, v1 in clipped if u0 <= u_mid <= u1)
        if not v_intervals:
            return False
        covered_until = target_v_min
        for v0, v1 in v_intervals:
            if v0 > covered_until + 1e-7:
                return False
            covered_until = max(covered_until, v1)
            if covered_until >= target_v_max - 1e-7:
                break
        if covered_until < target_v_max - 1e-7:
            return False

    return True


def _axis_separating_plane_proof(constraints: Constraints) -> tuple[str, list[str]] | None:
    """Check if any axis-aligned plane between start and goal is completely blocked by obstacles."""
    z_cap = min(constraints.bounds.max[2], constraints.max_altitude)
    effective_min = constraints.bounds.min
    effective_max = (constraints.bounds.max[0], constraints.bounds.max[1], z_cap)
    clearance = constraints.clearance

    for axis in range(3):
        s_val = constraints.start[axis]
        g_val = constraints.goal[axis]
        if abs(s_val - g_val) <= 1e-9:
            continue
        lo, hi = min(s_val, g_val), max(s_val, g_val)

        # Candidate cut planes along this axis: obstacle midpoints and interior sample planes
        cut_values: list[float] = []
        for obs in constraints.obstacles:
            mid = 0.5 * (obs.min[axis] + obs.max[axis])
            if lo < mid < hi:
                cut_values.append(mid)
            for edge in (obs.min[axis], obs.max[axis]):
                if lo < edge < hi:
                    cut_values.append(edge)
        for frac in (0.25, 0.5, 0.75):
            cut_values.append(lo + frac * (hi - lo))

        other_axes = [a for a in range(3) if a != axis]
        u_ax, v_ax = other_axes[0], other_axes[1]

        for plane_val in cut_values:
            if not (lo < plane_val < hi):
                continue

            rects: list[tuple[float, float, float, float]] = []
            blocking_ids: list[str] = []
            for obs in constraints.obstacles:
                d_axis = max(0.0, obs.min[axis] - plane_val, plane_val - obs.max[axis])
                if d_axis >= clearance - 1e-6:
                    continue
                rem = math.sqrt(max(0.0, (clearance - 1e-6) ** 2 - d_axis * d_axis))
                # Inner inscribed rectangles guaranteed within Euclidean distance < clearance:
                # 1) Full obstacle span on u_ax, expanded by rem on v_ax (d_u = 0)
                # 2) Expanded by rem on u_ax, full span on v_ax (d_v = 0)
                # 3) Corner square expansion by rem / sqrt(2) on both axes
                r_diag = rem / math.sqrt(2.0)
                rects.append((obs.min[u_ax], obs.max[u_ax], obs.min[v_ax] - rem, obs.max[v_ax] + rem))
                rects.append((obs.min[u_ax] - rem, obs.max[u_ax] + rem, obs.min[v_ax], obs.max[v_ax]))
                rects.append(
                    (
                        obs.min[u_ax] - r_diag,
                        obs.max[u_ax] + r_diag,
                        obs.min[v_ax] - r_diag,
                        obs.max[v_ax] + r_diag,
                    )
                )
                blocking_ids.append(obs.id)

            if _rect_union_covers_box(
                rects,
                effective_min[u_ax],
                effective_max[u_ax],
                effective_min[v_ax],
                effective_max[v_ax],
            ):
                axis_name = ("x", "y", "z")[axis]
                obs_desc = ", ".join(sorted(set(blocking_ids)))
                reason = (
                    f"Obstacle(s) [{obs_desc}] inflated by clearance {clearance} m span the entire "
                    f"allowed cross-section at {axis_name}={plane_val:.3f} m between start and goal."
                )
                return reason, sorted(set(blocking_ids))

    return None


def _max_distance_cell_to_box(cell_min: Point3D, cell_max: Point3D, obs: Obstacle) -> float:
    """Return upper bound on Euclidean distance from ANY point in cell to obstacle box."""
    total_sq = 0.0
    for axis in range(3):
        far = max(0.0, obs.min[axis] - cell_min[axis], cell_max[axis] - obs.max[axis])
        total_sq += far * far
    return math.sqrt(total_sq)


def _grid_disconnection_proof(constraints: Constraints, divisions: int = 24) -> str | None:
    """Conservative 3D voxel reachability proof: only reports disconnected if cells are strictly blocked."""
    z_cap = min(constraints.bounds.max[2], constraints.max_altitude)
    b_min = constraints.bounds.min
    b_max = (constraints.bounds.max[0], constraints.bounds.max[1], z_cap)

    if any(b_max[i] < b_min[i] - TOLERANCE_M for i in range(3)):
        return "Effective operating volume is empty (max_altitude is below bounds.min[z])."

    # Build coordinate partitions using obstacle edges and uniform grid lines
    axes_coords: list[list[float]] = []
    for axis in range(3):
        span = b_max[axis] - b_min[axis]
        if span <= 1e-9:
            axes_coords.append([b_min[axis], b_min[axis]])
            continue
        pts = {b_min[axis], b_max[axis], constraints.start[axis], constraints.goal[axis]}
        for i in range(1, divisions):
            pts.add(b_min[axis] + (span * i) / divisions)
        for obs in constraints.obstacles:
            for edge in (obs.min[axis], obs.max[axis]):
                if b_min[axis] < edge < b_max[axis]:
                    pts.add(edge)
        sorted_pts = sorted(pts)
        # Keep within reasonable grid size
        if len(sorted_pts) > 36:
            step = len(sorted_pts) / 35.0
            reduced = [sorted_pts[0]]
            for k in range(1, 35):
                reduced.append(sorted_pts[int(k * step)])
            reduced.append(sorted_pts[-1])
            sorted_pts = sorted(set(reduced))
        axes_coords.append(sorted_pts)

    nx = max(1, len(axes_coords[0]) - 1)
    ny = max(1, len(axes_coords[1]) - 1)
    nz = max(1, len(axes_coords[2]) - 1)

    def find_cell(pt: Point3D) -> tuple[int, int, int]:
        indices: list[int] = []
        for axis, count in enumerate((nx, ny, nz)):
            coords = axes_coords[axis]
            if len(coords) == 2 and coords[0] == coords[1]:
                indices.append(0)
                continue
            idx = count - 1
            for k in range(count):
                if pt[axis] <= coords[k + 1] + 1e-9:
                    idx = k
                    break
            indices.append(idx)
        return (indices[0], indices[1], indices[2])

    def cell_strictly_blocked(ix: int, iy: int, iz: int) -> bool:
        c_min = (axes_coords[0][ix], axes_coords[1][iy], axes_coords[2][iz])
        c_max = (axes_coords[0][ix + 1], axes_coords[1][iy + 1], axes_coords[2][iz + 1])
        for obs in constraints.obstacles:
            if _max_distance_cell_to_box(c_min, c_max, obs) < constraints.clearance - 1e-6:
                return True
        return False

    start_cell = find_cell(constraints.start)
    goal_cell = find_cell(constraints.goal)
    if cell_strictly_blocked(*start_cell) or cell_strictly_blocked(*goal_cell):
        return None  # Handled by start/goal check or boundary

    visited = {start_cell}
    queue: deque[tuple[int, int, int]] = deque([start_cell])
    blocked_cache: dict[tuple[int, int, int], bool] = {}

    while queue:
        cx, cy, cz = queue.popleft()
        if (cx, cy, cz) == goal_cell:
            return None
        for dx, dy, dz in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
            nx_i, ny_i, nz_i = cx + dx, cy + dy, cz + dz
            if not (0 <= nx_i < nx and 0 <= ny_i < ny and 0 <= nz_i < nz):
                continue
            nxt = (nx_i, ny_i, nz_i)
            if nxt in visited:
                continue
            is_blk = blocked_cache.get(nxt)
            if is_blk is None:
                is_blk = cell_strictly_blocked(*nxt)
                blocked_cache[nxt] = is_blk
            if not is_blk:
                visited.add(nxt)
                queue.append(nxt)

    return (
        "Obstacles inflated by clearance disconnect start from goal across the entire "
        "allowed 3D operating space (verified by conservative voxel reachability proof)."
    )


def analyze_feasibility(constraints: Constraints) -> dict[str, Any]:
    """Check whether any valid route can exist; returns proven infeasibility when mathematically justified."""
    # 1. Start or goal violates bounds, altitude, or obstacle clearance
    for label, pt in (("start", constraints.start), ("goal", constraints.goal)):
        if not point_in_bounds(pt, constraints.bounds, tol=TOLERANCE_M):
            return {
                "feasible": False,
                "proven_infeasible": True,
                "code": "START_OR_GOAL_INVALID",
                "reason": f"{label} point {list(pt)} lies outside scene bounds.",
            }
        if pt[2] > constraints.max_altitude + TOLERANCE_M:
            return {
                "feasible": False,
                "proven_infeasible": True,
                "code": "START_OR_GOAL_INVALID",
                "reason": (
                    f"{label} altitude z={pt[2]} m exceeds max_altitude {constraints.max_altitude} m."
                ),
            }
        for obs in constraints.obstacles:
            dist = distance_point_to_box(pt, obs.min, obs.max)
            if dist < constraints.clearance - TOLERANCE_M:
                return {
                    "feasible": False,
                    "proven_infeasible": True,
                    "code": "START_OR_GOAL_INVALID",
                    "reason": (
                        f"{label} point {list(pt)} is only {dist:.3f} m from obstacle '{obs.id}', "
                        f"violating minimum clearance {constraints.clearance} m."
                    ),
                }

    # 2. Straight-line distance exceeds max_distance
    straight_dist = distance_point_to_point(constraints.start, constraints.goal)
    if straight_dist > constraints.max_distance + TOLERANCE_M:
        return {
            "feasible": False,
            "proven_infeasible": True,
            "code": "DISTANCE_LIMIT",
            "reason": (
                f"Straight-line distance {straight_dist:.3f} m between start and goal exceeds "
                f"max_distance {constraints.max_distance} m."
            ),
        }

    # 3. Separating plane proof
    plane_proof = _axis_separating_plane_proof(constraints)
    if plane_proof is not None:
        reason, _ = plane_proof
        return {
            "feasible": False,
            "proven_infeasible": True,
            "code": "WALL_SEPARATES_START_GOAL",
            "reason": reason,
        }

    # 4. General 3D conservative voxel disconnection proof
    grid_proof = _grid_disconnection_proof(constraints)
    if grid_proof is not None:
        return {
            "feasible": False,
            "proven_infeasible": True,
            "code": "WALL_SEPARATES_START_GOAL",
            "reason": grid_proof,
        }

    return {
        "feasible": True,
        "proven_infeasible": False,
        "code": None,
        "reason": None,
    }
