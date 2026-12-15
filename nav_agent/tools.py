"""Deterministic navigation tools exposed to the LLM planner."""

from __future__ import annotations

import heapq
import json
from pathlib import Path
from typing import Any, Sequence

from nav_agent.config import DISTINCT_THRESHOLD_M, MAX_ATTEMPTS, MAX_WAYPOINTS, TOLERANCE_M
from nav_agent.feasibility import analyze_feasibility
from nav_agent.geometry import (
    distance_point_to_point,
    min_clearance_to_obstacles,
    point_in_bounds,
    routes_are_distinct,
    sample_route_points,
)
from nav_agent.logger import JsonLineLogger
from nav_agent.metrics import calculate_route_metrics
from nav_agent.ranking import rank_valid_routes
from nav_agent.state import (
    AgentState,
    Constraints,
    Obstacle,
    Point3D,
    RejectedRoute,
    Route,
    RouteValidation,
    Scene,
    ValidationChecks,
)
from nav_agent.validator import segment_is_valid, validate_route_against_constraints


TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "update_constraints",
            "description": (
                "Update active navigation constraints from the user's natural-language request "
                "(preference, max_altitude, max_distance, clearance, or loading obstacles from a named case). "
                "Unmentioned constraints are preserved."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "preference": {
                        "type": "string",
                        "enum": ["shortest", "clearance"],
                        "description": "Route ranking preference.",
                    },
                    "max_altitude": {
                        "type": "number",
                        "description": "New maximum altitude cap (z) in metres.",
                    },
                    "max_distance": {
                        "type": "number",
                        "description": "New maximum route length in metres.",
                    },
                    "clearance": {
                        "type": "number",
                        "description": "New minimum obstacle clearance in metres.",
                    },
                    "case_name": {
                        "type": "string",
                        "description": "Case identifier when the user asks to use obstacles from a case (e.g. 'B' or 'case_b').",
                    },
                },
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_feasibility",
            "description": (
                "Check mathematically whether any valid route can exist under current constraints "
                "(validates start/goal, straight-line distance limit, and obstacle cross-section blockage)."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_routes",
            "description": (
                "Run deterministic 3D route generation using the chosen strategy. "
                "Each call counts as 1 planning attempt (max 12). Returns candidate IDs and waypoints."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "strategy": {
                        "type": "string",
                        "enum": [
                            "direct",
                            "horizontal_detour",
                            "vertical_detour",
                            "clearance_maximizing",
                            "alternative_corridor",
                            "auto",
                        ],
                        "description": "Deterministic route generation strategy.",
                    },
                    "num_candidates": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": 8,
                        "description": "Maximum number of candidate routes to return.",
                    },
                },
                "required": ["strategy"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "validate_route",
            "description": (
                "Validate one or more candidate routes against bounds, altitude, obstacle clearance, "
                "and maximum distance along entire line segments."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "candidate_ids": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Candidate route IDs returned by generate_routes. Omit to validate all pending candidates.",
                    }
                },
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "calculate_metrics",
            "description": "Compute exact length_m and min_clearance_m (rounded to 3 decimals) for a route.",
            "parameters": {
                "type": "object",
                "properties": {
                    "route_id": {
                        "type": "string",
                        "description": "ID of a valid or pending route.",
                    }
                },
                "required": ["route_id"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "rank_routes",
            "description": (
                "Select up to 3 distinct valid routes (>= 1.5 m apart) and rank them according to the active preference."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "additionalProperties": False,
            },
        },
    },
]


def _clamp_point(pt: Point3D, constraints: Constraints) -> Point3D:
    z_cap = min(constraints.bounds.max[2], constraints.max_altitude)
    return (
        min(max(pt[0], constraints.bounds.min[0]), constraints.bounds.max[0]),
        min(max(pt[1], constraints.bounds.min[1]), constraints.bounds.max[1]),
        min(max(pt[2], constraints.bounds.min[2]), z_cap),
    )


def _simplify_waypoints(
    waypoints: Sequence[Point3D],
    constraints: Constraints,
    preserve_min_clearance: float | None = None,
) -> list[Point3D]:
    """Greedy string-pulling shortcutting preserving segment validity (and optionally min clearance)."""
    if len(waypoints) <= 2:
        return list(waypoints)

    pts = list(waypoints)
    # Remove near-duplicate consecutive points
    cleaned: list[Point3D] = [pts[0]]
    for pt in pts[1:]:
        if distance_point_to_point(pt, cleaned[-1]) > 1e-5:
            cleaned.append(pt)
    if len(cleaned) <= 2:
        return cleaned

    simplified: list[Point3D] = [cleaned[0]]
    idx = 0
    while idx < len(cleaned) - 1:
        farthest = idx + 1
        for probe in range(len(cleaned) - 1, idx + 1, -1):
            p0, p1 = cleaned[idx], cleaned[probe]
            if not segment_is_valid(p0, p1, constraints):
                continue
            if preserve_min_clearance is not None:
                seg_clr = min_clearance_to_obstacles((p0, p1), constraints.obstacles)
                if seg_clr < preserve_min_clearance - 1e-6:
                    continue
            farthest = probe
            break
        simplified.append(cleaned[farthest])
        idx = farthest

    if len(simplified) > MAX_WAYPOINTS:
        # Subsample interior points if unusually long while keeping start/goal
        step = max(1, (len(simplified) - 2) // (MAX_WAYPOINTS - 2))
        reduced = [simplified[0]] + simplified[1:-1:step][: MAX_WAYPOINTS - 2] + [simplified[-1]]
        return reduced
    return simplified


def _build_adaptive_axes(constraints: Constraints) -> tuple[list[float], list[float], list[float]]:
    """Construct adaptive 3D lattice coordinates from bounds, obstacles, clearances, and corridor midpoints."""
    b_min = constraints.bounds.min
    z_cap = min(constraints.bounds.max[2], constraints.max_altitude)
    b_max = (constraints.bounds.max[0], constraints.bounds.max[1], z_cap)
    clr = constraints.clearance

    axes: list[list[float]] = []
    for axis in range(3):
        lo, hi = b_min[axis], b_max[axis]
        if hi < lo - TOLERANCE_M:
            axes.append([lo])
            continue

        coords: set[float] = {
            lo,
            hi,
            constraints.start[axis],
            constraints.goal[axis],
        }
        # Uniform samples across operating span
        span = hi - lo
        for k in range(1, 8):
            coords.add(lo + (span * k) / 8.0)

        # Obstacle clearance faces + wider margins
        faces: list[float] = [lo, hi]
        for obs in constraints.obstacles:
            faces.extend([obs.min[axis], obs.max[axis]])
            for offset in (0.0, 0.1, 0.3, 0.8, 1.5, 2.5):
                coords.add(obs.min[axis] - clr - offset)
                coords.add(obs.max[axis] + clr + offset)

        # Midpoints between consecutive obstacle faces / bounds (discovers narrow corridors/slits)
        sorted_faces = sorted(set(f for f in faces if lo - 1e-9 <= f <= hi + 1e-9))
        for i in range(len(sorted_faces) - 1):
            coords.add(0.5 * (sorted_faces[i] + sorted_faces[i + 1]))

        valid_sorted = sorted(c for c in coords if lo - 1e-9 <= c <= hi + 1e-9)
        clamped = [min(max(c, lo), hi) for c in valid_sorted]

        # Deduplicate values closer than 0.04 m, but always retain exact start/goal coordinates.
        must_keep = {constraints.start[axis], constraints.goal[axis], lo, hi}
        deduped: list[float] = []
        for val in clamped:
            if not deduped or val in must_keep or abs(val - deduped[-1]) >= 0.04:
                if deduped and val in must_keep and abs(val - deduped[-1]) < 0.04 and deduped[-1] not in must_keep:
                    deduped[-1] = val
                elif not deduped or abs(val - deduped[-1]) >= 1e-5:
                    deduped.append(val)

        # Cap per-axis resolution to keep search fast (<25 ms)
        if len(deduped) > 16:
            indices = sorted(
                set(
                    [0, len(deduped) - 1]
                    + [int(i * (len(deduped) - 1) / 13) for i in range(14)]
                    + [i for i, v in enumerate(deduped) if v in must_keep]
                )
            )
            deduped = [deduped[i] for i in indices]

        axes.append(deduped)

    return axes[0], axes[1], axes[2]


def _astar_lattice(
    constraints: Constraints,
    *,
    axes: tuple[list[float], list[float], list[float]],
    repulsion_points: Sequence[Point3D] = (),
    repulsion_radius: float = 2.0,
    repulsion_weight: float = 25.0,
    axis_bias: tuple[float, float, float] | None = None,
    z_penalty: float = 0.0,
    maximize_clearance: bool = False,
) -> list[Point3D] | None:
    """Run deterministic 26-connected 3D A* or bottleneck-clearance Dijkstra on the adaptive lattice."""
    xs, ys, zs = axes
    nx, ny, nz = len(xs), len(ys), len(zs)

    def nearest_idx(vals: list[float], target: float) -> int:
        return min(range(len(vals)), key=lambda i: abs(vals[i] - target))

    start_idx = (
        nearest_idx(xs, constraints.start[0]),
        nearest_idx(ys, constraints.start[1]),
        nearest_idx(zs, constraints.start[2]),
    )
    goal_idx = (
        nearest_idx(xs, constraints.goal[0]),
        nearest_idx(ys, constraints.goal[1]),
        nearest_idx(zs, constraints.goal[2]),
    )

    def node_pt(idx: tuple[int, int, int]) -> Point3D:
        return (xs[idx[0]], ys[idx[1]], zs[idx[2]])

    if not point_in_bounds(node_pt(start_idx), constraints.bounds) or not point_in_bounds(
        node_pt(goal_idx), constraints.bounds
    ):
        return None

    neighbors_26 = [
        (dx, dy, dz)
        for dx in (-1, 0, 1)
        for dy in (-1, 0, 1)
        for dz in (-1, 0, 1)
        if not (dx == 0 and dy == 0 and dz == 0)
    ]

    def repulsion_cost(mid: Point3D) -> float:
        if not repulsion_points:
            return 0.0
        # Ignore repulsion very close to start or goal so endpoints remain reachable
        if (
            distance_point_to_point(mid, constraints.start) < 1.2
            or distance_point_to_point(mid, constraints.goal) < 1.2
        ):
            return 0.0
        min_d = min(distance_point_to_point(mid, rp) for rp in repulsion_points)
        if min_d < repulsion_radius:
            return repulsion_weight * (1.0 - min_d / repulsion_radius)
        return 0.0

    def bias_cost(pt: Point3D) -> float:
        if axis_bias is None:
            return 0.0
        bx, by, bz = axis_bias
        # Small gentle directional nudge (in metres) toward preferred half-space
        cost = 0.0
        if by != 0.0:
            cost += max(0.0, (constraints.start[1] - pt[1]) * by) * 0.35
        if bz != 0.0:
            cost += max(0.0, (constraints.start[2] - pt[2]) * bz) * 0.35
        if bx != 0.0:
            cost += max(0.0, (constraints.start[0] - pt[0]) * bx) * 0.35
        return cost

    goal_pt = node_pt(goal_idx)
    counter = 0

    if maximize_clearance:
        # Priority: (-bottleneck_clearance, path_length)
        best_state: dict[tuple[int, int, int], tuple[float, float]] = {start_idx: (float("inf"), 0.0)}
        parent: dict[tuple[int, int, int], tuple[int, int, int]] = {}
        heap: list[tuple[float, float, int, tuple[int, int, int]]] = [(-float("inf"), 0.0, 0, start_idx)]

        while heap:
            neg_clr, dist_so_far, _, curr = heapq.heappop(heap)
            curr_clr = -neg_clr
            recorded = best_state.get(curr)
            if recorded is not None and (curr_clr < recorded[0] - 1e-9 or (abs(curr_clr - recorded[0]) <= 1e-9 and dist_so_far > recorded[1] + 1e-9)):
                continue
            if curr == goal_idx:
                path = [goal_pt]
                cur = goal_idx
                while cur in parent:
                    cur = parent[cur]
                    path.append(node_pt(cur))
                path.reverse()
                path[0] = constraints.start
                path[-1] = constraints.goal
                return _simplify_waypoints(
                    path,
                    constraints,
                    preserve_min_clearance=curr_clr if curr_clr < float("inf") else None,
                )

            p0 = node_pt(curr)
            for dx, dy, dz in neighbors_26:
                nx_i, ny_i, nz_i = curr[0] + dx, curr[1] + dy, curr[2] + dz
                if not (0 <= nx_i < nx and 0 <= ny_i < ny and 0 <= nz_i < nz):
                    continue
                nxt = (nx_i, ny_i, nz_i)
                p1 = node_pt(nxt)
                if not segment_is_valid(p0, p1, constraints):
                    continue
                seg_len = distance_point_to_point(p0, p1)
                new_dist = dist_so_far + seg_len
                if new_dist > constraints.max_distance + TOLERANCE_M:
                    continue
                seg_clr = min_clearance_to_obstacles((p0, p1), constraints.obstacles)
                mid = (0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1]), 0.5 * (p0[2] + p1[2]))
                eff_clr = min(curr_clr, seg_clr)
                if repulsion_points and repulsion_cost(mid) > 0.0:
                    eff_clr = max(0.0, eff_clr - 1.5)
                prev = best_state.get(nxt)
                if prev is None or eff_clr > prev[0] + 1e-9 or (
                    abs(eff_clr - prev[0]) <= 1e-9 and new_dist < prev[1] - 1e-9
                ):
                    best_state[nxt] = (eff_clr, new_dist)
                    parent[nxt] = curr
                    counter += 1
                    heapq.heappush(heap, (-eff_clr, new_dist, counter, nxt))
        return None

    # Standard weighted A* minimizing path distance + corridor penalties
    g_score: dict[tuple[int, int, int], float] = {start_idx: 0.0}
    real_dist: dict[tuple[int, int, int], float] = {start_idx: 0.0}
    parent = {}
    h0 = distance_point_to_point(node_pt(start_idx), goal_pt)
    open_heap: list[tuple[float, float, int, tuple[int, int, int]]] = [(h0, 0.0, 0, start_idx)]
    closed: set[tuple[int, int, int]] = set()

    while open_heap:
        _, g_curr, _, curr = heapq.heappop(open_heap)
        if curr in closed:
            continue
        if curr == goal_idx:
            path = [goal_pt]
            cur = goal_idx
            while cur in parent:
                cur = parent[cur]
                path.append(node_pt(cur))
            path.reverse()
            path[0] = constraints.start
            path[-1] = constraints.goal
            return _simplify_waypoints(path, constraints)
        closed.add(curr)

        p0 = node_pt(curr)
        d0 = real_dist[curr]
        for dx, dy, dz in neighbors_26:
            nx_i, ny_i, nz_i = curr[0] + dx, curr[1] + dy, curr[2] + dz
            if not (0 <= nx_i < nx and 0 <= ny_i < ny and 0 <= nz_i < nz):
                continue
            nxt = (nx_i, ny_i, nz_i)
            if nxt in closed:
                continue
            p1 = node_pt(nxt)
            if not segment_is_valid(p0, p1, constraints):
                continue
            seg_len = distance_point_to_point(p0, p1)
            new_real_d = d0 + seg_len
            if new_real_d > constraints.max_distance + TOLERANCE_M:
                continue
            mid = (0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1]), 0.5 * (p0[2] + p1[2]))
            step_cost = seg_len + repulsion_cost(mid) + bias_cost(p1) + z_penalty * abs(p1[2] - p0[2])
            tentative_g = g_curr + step_cost
            if tentative_g < g_score.get(nxt, float("inf")) - 1e-9:
                g_score[nxt] = tentative_g
                real_dist[nxt] = new_real_d
                parent[nxt] = curr
                counter += 1
                f_score = tentative_g + distance_point_to_point(p1, goal_pt)
                heapq.heappush(open_heap, (f_score, tentative_g, counter, nxt))

    return None


def _geometric_detour_candidates(constraints: Constraints, direction: str) -> list[list[Point3D]]:
    """Build deterministic geometric detours around blocking obstacles along horizontal or vertical sides."""
    s = constraints.start
    g = constraints.goal
    clr = constraints.clearance
    candidates: list[list[Point3D]] = []

    blocking = [
        obs
        for obs in constraints.obstacles
        if min_clearance_to_obstacles((s, g), [obs]) < clr - TOLERANCE_M
    ]
    if not blocking:
        blocking = list(constraints.obstacles)

    if not blocking:
        return candidates

    x_min = min(o.min[0] for o in blocking)
    x_max = max(o.max[0] for o in blocking)
    y_min = min(o.min[1] for o in blocking)
    y_max = max(o.max[1] for o in blocking)
    z_max = max(o.max[2] for o in blocking)
    z_min = min(o.min[2] for o in blocking)
    z_mid = 0.5 * (s[2] + g[2])

    if direction == "horizontal":
        for margin in (0.0, 0.1, 0.3, 0.8, 1.6, 2.5):
            x_enter = max(constraints.bounds.min[0], x_min - clr - margin)
            x_exit = min(constraints.bounds.max[0], x_max + clr + margin)
            # +y side
            y_pos = min(constraints.bounds.max[1], y_max + clr + margin)
            candidates.append([s, (x_enter, y_pos, z_mid), (x_exit, y_pos, z_mid), g])
            # -y side
            y_neg = max(constraints.bounds.min[1], y_min - clr - margin)
            candidates.append([s, (x_enter, y_neg, z_mid), (x_exit, y_neg, z_mid), g])
        # Boundary-hugging wide detours
        candidates.append([s, (x_min, constraints.bounds.max[1], z_mid), (x_max, constraints.bounds.max[1], z_mid), g])
        candidates.append([s, (x_min, constraints.bounds.min[1], z_mid), (x_max, constraints.bounds.min[1], z_mid), g])
    elif direction == "vertical":
        z_cap = min(constraints.bounds.max[2], constraints.max_altitude)
        y_mid = 0.5 * (s[1] + g[1])
        for margin in (0.0, 0.1, 0.3, 0.8, 1.5):
            x_enter = max(constraints.bounds.min[0], x_min - clr - margin)
            x_exit = min(constraints.bounds.max[0], x_max + clr + margin)
            z_over = min(z_cap, z_max + clr + margin)
            candidates.append([s, (x_enter, y_mid, z_over), (x_exit, y_mid, z_over), g])
            z_under = max(constraints.bounds.min[2], z_min - clr - margin)
            candidates.append([s, (x_enter, y_mid, z_under), (x_exit, y_mid, z_under), g])

    # Clamp all intermediate waypoints cleanly
    return [[s] + [_clamp_point(pt, constraints) for pt in route[1:-1]] + [g] for route in candidates]


def _collect_repulsion_points(state: AgentState) -> list[Point3D]:
    pts: list[Point3D] = []
    for route in state.valid_routes:
        pts.extend(sample_route_points(route.waypoints, step_m=0.25))
    return pts


def _is_novel_candidate(waypoints: Sequence[Point3D], existing: Sequence[Sequence[Point3D]]) -> bool:
    for other in existing:
        if not routes_are_distinct(waypoints, other, threshold_m=DISTINCT_THRESHOLD_M):
            return False
    return True


def update_constraints(
    state: AgentState,
    logger: JsonLineLogger,
    *,
    preference: str | None = None,
    max_altitude: float | None = None,
    max_distance: float | None = None,
    clearance: float | None = None,
    case_name: str | None = None,
) -> dict[str, Any]:
    """Update active constraints on AgentState while preserving unchanged fields."""
    changed: dict[str, Any] = {}
    geometry_changed = False

    if case_name:
        normalized = case_name.strip().lower().replace(" ", "_")
        if not normalized.startswith("case_"):
            normalized = f"case_{normalized}"
        if not normalized.endswith(".json"):
            normalized = f"{normalized}.json"
        scene_dir = Path(state.scene_dir).resolve()
        candidate_path = (scene_dir / normalized).resolve()
        if candidate_path.parent != scene_dir:
            raise ValueError(f"Invalid case reference '{case_name}': path escapes scene directory")
        if not candidate_path.is_file():
            raise FileNotFoundError(f"Referenced case file not found: {candidate_path}")

        loaded_scene = Scene.model_validate(json.loads(candidate_path.read_text(encoding="utf-8")))
        state.constraints.obstacles = [obs.model_copy(deep=True) for obs in loaded_scene.obstacles]
        state.constraints.scene_id = loaded_scene.id
        changed["obstacles"] = [obs.id for obs in state.constraints.obstacles]
        changed["scene_id"] = loaded_scene.id
        geometry_changed = True

    if max_altitude is not None:
        state.constraints.max_altitude = float(max_altitude)
        changed["max_altitude"] = float(max_altitude)
        geometry_changed = True

    if max_distance is not None:
        val = float(max_distance)
        if val <= 0:
            raise ValueError("max_distance must be > 0")
        state.constraints.max_distance = val
        changed["max_distance"] = val
        geometry_changed = True

    if clearance is not None:
        val = float(clearance)
        if val < 0:
            raise ValueError("clearance must be >= 0")
        state.constraints.clearance = val
        changed["clearance"] = val
        geometry_changed = True

    if preference is not None:
        if preference not in ("shortest", "clearance"):
            raise ValueError(f"Invalid preference '{preference}'")
        state.constraints.preference = preference
        changed["preference"] = preference

    if geometry_changed:
        # Reset route caches when physical constraints change so unvalidated routes are never reused.
        state.pending_candidates.clear()
        state.valid_routes.clear()
        state.rejected_routes.clear()
        state.ranked_routes.clear()
        state.recommended_route_id = None
        state.feasibility_checked = False
        state.feasibility_result = None
        state.shortfall = None

    logger.log("constraints_updated", changed=changed, active=state.constraints.to_constraints_applied_dict())
    return {
        "updated": changed,
        "constraints_applied": state.constraints.to_constraints_applied_dict(),
        "preference": state.constraints.preference,
    }


def check_feasibility(state: AgentState, logger: JsonLineLogger) -> dict[str, Any]:
    """Run mathematical feasibility check and cache result in AgentState."""
    result = analyze_feasibility(state.constraints)
    state.feasibility_checked = True
    state.feasibility_result = result
    logger.log("feasibility_result", **result)
    return result


def generate_routes(
    state: AgentState,
    logger: JsonLineLogger,
    *,
    strategy: str = "auto",
    num_candidates: int = 5,
) -> dict[str, Any]:
    """Generate deterministic candidate routes for the given strategy (1 planning attempt)."""
    if state.attempts >= state.max_attempts:
        return {
            "attempt": state.attempts,
            "max_attempts": state.max_attempts,
            "candidates": [],
            "budget_exhausted": True,
        }

    state.attempts += 1
    state.strategies_tried.append(strategy)
    constraints = state.constraints
    raw_candidates: list[tuple[list[Point3D], str]] = []

    if strategy == "direct":
        raw_candidates.append(([constraints.start, constraints.goal], "direct"))
    else:
        axes = _build_adaptive_axes(constraints)
        repulsion_pts = _collect_repulsion_points(state)

        if strategy == "horizontal_detour":
            for pts in _geometric_detour_candidates(constraints, "horizontal"):
                raw_candidates.append((pts, "horizontal_detour"))
            for bias in ((0.0, 1.0, 0.0), (0.0, -1.0, 0.0)):
                path = _astar_lattice(
                    constraints,
                    axes=axes,
                    repulsion_points=repulsion_pts,
                    axis_bias=bias,
                    z_penalty=0.5,
                )
                if path:
                    raw_candidates.append((path, "horizontal_astar"))

        elif strategy == "vertical_detour":
            for pts in _geometric_detour_candidates(constraints, "vertical"):
                raw_candidates.append((pts, "vertical_detour"))
            for bias in ((0.0, 0.0, 1.0), (0.0, 0.0, -1.0)):
                path = _astar_lattice(
                    constraints,
                    axes=axes,
                    repulsion_points=repulsion_pts,
                    axis_bias=bias,
                )
                if path:
                    raw_candidates.append((path, "vertical_astar"))

        elif strategy == "clearance_maximizing":
            best_clr_path = _astar_lattice(constraints, axes=axes, maximize_clearance=True)
            if best_clr_path:
                raw_candidates.append((best_clr_path, "clearance_dijkstra"))
            # Also search distinct high-clearance corridor away from accepted routes
            if repulsion_pts:
                alt_clr = _astar_lattice(
                    constraints,
                    axes=axes,
                    repulsion_points=repulsion_pts,
                    maximize_clearance=True,
                )
                if alt_clr:
                    raw_candidates.append((alt_clr, "clearance_alt_dijkstra"))
            for pts in _geometric_detour_candidates(constraints, "horizontal"):
                raw_candidates.append((pts, "horizontal_wide"))

        elif strategy in ("alternative_corridor", "auto"):
            # Try distinct corridor searches across multiple directional biases + clearance Dijkstra
            for label, kwargs in (
                ("astar_base", {"repulsion_points": repulsion_pts}),
                ("astar_pos_y", {"repulsion_points": repulsion_pts, "axis_bias": (0.0, 1.5, 0.0)}),
                ("astar_neg_y", {"repulsion_points": repulsion_pts, "axis_bias": (0.0, -1.5, 0.0)}),
                ("astar_pos_z", {"repulsion_points": repulsion_pts, "axis_bias": (0.0, 0.0, 1.5)}),
                ("clearance_dijkstra", {"maximize_clearance": True}),
            ):
                path = _astar_lattice(constraints, axes=axes, **kwargs)
                if path:
                    raw_candidates.append((path, label))
            for pts in _geometric_detour_candidates(constraints, "horizontal"):
                raw_candidates.append((pts, "horizontal_detour"))
            for pts in _geometric_detour_candidates(constraints, "vertical"):
                raw_candidates.append((pts, "vertical_detour"))
        else:
            raise ValueError(f"Unknown route generation strategy: '{strategy}'")

    # Prefer valid distinct candidates first, but keep invalid ones if nothing valid was found so validator can reject & log
    existing_valid_wps = [r.waypoints for r in state.valid_routes]
    valid_novel: list[tuple[list[Point3D], str]] = []
    valid_other: list[tuple[list[Point3D], str]] = []
    invalid_samples: list[tuple[list[Point3D], str]] = []
    seen_wps: set[tuple[Point3D, ...]] = set()

    for wps, strat_label in raw_candidates:
        key = tuple(tuple(round(c, 4) for c in pt) for pt in wps)
        if key in seen_wps:
            continue
        seen_wps.add(key)

        check = validate_route_against_constraints(wps, constraints)
        if check["status"] == "valid":
            if _is_novel_candidate(wps, existing_valid_wps + [item[0] for item in valid_novel]):
                valid_novel.append((wps, strat_label))
            else:
                valid_other.append((wps, strat_label))
        else:
            invalid_samples.append((wps, strat_label))

    chosen: list[tuple[list[Point3D], str]] = []
    for bucket in (valid_novel, valid_other, invalid_samples):
        for item in bucket:
            if len(chosen) >= num_candidates:
                break
            chosen.append(item)
        if len(chosen) >= num_candidates:
            break

    created: list[dict[str, Any]] = []
    for wps, strat_label in chosen:
        cid = f"C{state.next_route_seq}"
        state.next_route_seq += 1
        route = Route(id=cid, waypoints=wps, strategy=strat_label)
        state.pending_candidates[cid] = route
        created.append(
            {
                "id": cid,
                "strategy": strat_label,
                "waypoints": [[round(float(c), 4) for c in pt] for pt in route.waypoints],
            }
        )

    logger.log(
        "generate_routes",
        attempt=state.attempts,
        strategy=strategy,
        generated_count=len(created),
        candidate_ids=[c["id"] for c in created],
    )
    return {
        "attempt": state.attempts,
        "max_attempts": state.max_attempts,
        "strategy": strategy,
        "candidates": created,
    }


def validate_route(
    state: AgentState,
    logger: JsonLineLogger,
    *,
    candidate_ids: list[str] | None = None,
) -> dict[str, Any]:
    """Validate candidate routes against all scene constraints and update valid/rejected lists."""
    ids_to_check = candidate_ids if candidate_ids is not None else list(state.pending_candidates.keys())
    results: list[dict[str, Any]] = []

    for cid in ids_to_check:
        candidate = state.pending_candidates.pop(cid, None)
        if candidate is None:
            # Check if already validated in valid_routes
            existing = next((r for r in state.valid_routes if r.id == cid), None)
            if existing is not None:
                results.append(
                    {
                        "id": cid,
                        "status": "valid",
                        "length_m": existing.length_m,
                        "min_clearance_m": existing.min_clearance_m,
                    }
                )
            continue

        val = validate_route_against_constraints(candidate.waypoints, state.constraints)
        if val["status"] == "valid":
            candidate.length_m = val["length_m"]
            candidate.min_clearance_m = val["min_clearance_m"]
            candidate.validation = RouteValidation(
                status="valid",
                checks=ValidationChecks(**val["checks"]),
            )
            state.valid_routes.append(candidate)
            logger.log(
                "validation_result",
                route_id=cid,
                status="valid",
                length_m=candidate.length_m,
                min_clearance_m=candidate.min_clearance_m,
            )
            results.append(
                {
                    "id": cid,
                    "status": "valid",
                    "checks": val["checks"],
                    "length_m": candidate.length_m,
                    "min_clearance_m": candidate.min_clearance_m,
                }
            )
        else:
            rej_id = f"X{state.next_rejected_seq}"
            state.next_rejected_seq += 1
            failed = [c for c in val["failed_checks"] if c in ("obstacle_clearance", "bounds", "altitude", "distance")]
            if not failed:
                failed = ["bounds"]
            rejected = RejectedRoute(id=rej_id, waypoints=candidate.waypoints, failed_checks=failed)
            state.rejected_routes.append(rejected)
            logger.log(
                "validation_result",
                route_id=rej_id,
                candidate_id=cid,
                status="invalid",
                failed_checks=failed,
                errors=val["errors"],
            )
            results.append(
                {
                    "id": cid,
                    "rejected_id": rej_id,
                    "status": "invalid",
                    "failed_checks": failed,
                    "errors": val["errors"],
                }
            )

    distinct_preview = rank_valid_routes(state.valid_routes, state.constraints.preference)
    return {
        "validated": results,
        "valid_pool_count": len(state.valid_routes),
        "distinct_valid_count": len(distinct_preview),
    }


def calculate_metrics(
    state: AgentState,
    logger: JsonLineLogger,
    *,
    route_id: str,
) -> dict[str, Any]:
    """Compute exact length_m and min_clearance_m for a candidate or validated route."""
    route = state.pending_candidates.get(route_id) or next(
        (r for r in state.valid_routes if r.id == route_id), None
    )
    if route is None:
        raise ValueError(f"Route '{route_id}' not found in pending or valid routes")

    metrics = calculate_route_metrics(
        route.waypoints,
        state.constraints.obstacles,
        bounds=state.constraints.bounds,
    )
    route.length_m = metrics["length_m"]
    route.min_clearance_m = metrics["min_clearance_m"]
    logger.log("calculate_metrics", route_id=route_id, **metrics)
    return {"route_id": route_id, **metrics}


def rank_routes(state: AgentState, logger: JsonLineLogger) -> dict[str, Any]:
    """Rank distinct valid routes according to active preference."""
    ranked = rank_valid_routes(state.valid_routes, state.constraints.preference)
    state.ranked_routes = ranked
    state.recommended_route_id = ranked[0].id if ranked else None

    summary = [
        {
            "id": r.id,
            "rank": r.rank,
            "length_m": r.length_m,
            "min_clearance_m": r.min_clearance_m,
            "waypoints_count": len(r.waypoints),
        }
        for r in ranked
    ]
    logger.log(
        "ranking_decision",
        preference=state.constraints.preference,
        recommended_route_id=state.recommended_route_id,
        ranked_routes=summary,
    )
    return {
        "preference": state.constraints.preference,
        "distinct_valid_count": len(ranked),
        "recommended_route_id": state.recommended_route_id,
        "ranked_routes": summary,
    }


class ToolRegistry:
    """Dispatches named tool calls to deterministic Python functions with state and logging."""

    def __init__(self, state: AgentState, logger: JsonLineLogger) -> None:
        self.state = state
        self.logger = logger

    def execute(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        """Execute a named deterministic tool with validated arguments."""
        if name == "update_constraints":
            return update_constraints(
                self.state,
                self.logger,
                preference=arguments.get("preference"),
                max_altitude=arguments.get("max_altitude"),
                max_distance=arguments.get("max_distance"),
                clearance=arguments.get("clearance"),
                case_name=arguments.get("case_name"),
            )
        if name == "check_feasibility":
            return check_feasibility(self.state, self.logger)
        if name == "generate_routes":
            return generate_routes(
                self.state,
                self.logger,
                strategy=str(arguments.get("strategy", "auto")),
                num_candidates=int(arguments.get("num_candidates", 5)),
            )
        if name == "validate_route":
            return validate_route(
                self.state,
                self.logger,
                candidate_ids=arguments.get("candidate_ids"),
            )
        if name == "calculate_metrics":
            return calculate_metrics(
                self.state,
                self.logger,
                route_id=str(arguments["route_id"]),
            )
        if name == "rank_routes":
            return rank_routes(self.state, self.logger)
        raise ValueError(f"Unknown tool: '{name}'")
