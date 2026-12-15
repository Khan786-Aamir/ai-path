"""Result builder and JSON Schema validator."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import jsonschema

from nav_agent.config import DEFAULT_SCHEMA_PATH, MAX_ATTEMPTS
from nav_agent.state import AgentState, ErrorInfo, Shortfall


@lru_cache(maxsize=4)
def _load_schema(schema_path: str) -> dict[str, Any]:
    return json.loads(Path(schema_path).read_text(encoding="utf-8"))


def validate_result_schema(payload: dict[str, Any], schema_path: Path = DEFAULT_SCHEMA_PATH) -> None:
    """Validate result payload against schema/result.schema.json."""
    schema = _load_schema(str(schema_path.resolve()))
    jsonschema.validate(instance=payload, schema=schema)


def build_error_result(
    *,
    scene_id: str,
    request: str,
    error: ErrorInfo,
    attempts: int = 0,
    constraints_applied: dict[str, Any] | None = None,
    preference: str | None = None,
    rejected_routes: list[dict[str, Any]] | None = None,
    schema_path: Path = DEFAULT_SCHEMA_PATH,
) -> dict[str, Any]:
    """Construct and schema-validate an error result object."""
    payload: dict[str, Any] = {
        "schema_version": "1.0",
        "scene_id": scene_id or "unknown",
        "request": request,
        "status": "error",
        "preference": preference if preference in ("shortest", "clearance") else None,
        "constraints_applied": constraints_applied,
        "routes": [],
        "recommended_route_id": None,
        "attempts": max(0, min(attempts, MAX_ATTEMPTS)),
        "max_attempts": MAX_ATTEMPTS,
        "error": error.model_dump(),
        "explanation": f"Execution failed ({error.code}): {error.message}",
    }
    if rejected_routes:
        payload["rejected_routes"] = rejected_routes
    validate_result_schema(payload, schema_path=schema_path)
    return payload


def build_result_from_state(
    state: AgentState,
    explanation: str,
    schema_path: Path = DEFAULT_SCHEMA_PATH,
) -> dict[str, Any]:
    """Build and schema-validate the final result.json payload from AgentState."""
    ranked = state.ranked_routes[:3]
    # Enforce honesty rule: only routes that passed validator may appear.
    validated_ranked = [
        r for r in ranked if r.validation is not None and r.validation.status == "valid"
    ]
    serialized_routes = [r.to_result_dict() for r in validated_ranked]
    recommended_id = validated_ranked[0].id if validated_ranked else None
    state.recommended_route_id = recommended_id

    count = len(serialized_routes)
    shortfall: Shortfall | None = state.shortfall

    if count == 3:
        status = "ok"
    elif 1 <= count <= 2:
        status = "partial"
        if shortfall is None:
            shortfall = Shortfall(
                kind="budget_exhausted",
                code="FEWER_DISTINCT_ROUTES_EXIST"
                if state.attempts < state.max_attempts
                else "SEARCH_BUDGET_EXHAUSTED",
                reason=(
                    f"Only {count} distinct valid route(s) found within {state.attempts} "
                    f"planning attempt(s) (distinct threshold 1.5 m)."
                ),
            )
    elif state.feasibility_result and state.feasibility_result.get("proven_infeasible"):
        status = "infeasible"
        if shortfall is None:
            shortfall = Shortfall(
                kind="proven",
                code=state.feasibility_result.get("code") or "OTHER",
                reason=state.feasibility_result.get("reason")
                or "No valid route exists under the active constraints.",
            )
    else:
        status = "not_found"
        if shortfall is None:
            shortfall = Shortfall(
                kind="budget_exhausted",
                code="SEARCH_BUDGET_EXHAUSTED",
                reason=(
                    f"No valid route was found within {state.attempts} planning attempt(s) "
                    f"and infeasibility could not be mathematically proven."
                ),
            )

    payload: dict[str, Any] = {
        "schema_version": "1.0",
        "scene_id": state.constraints.scene_id,
        "request": state.request,
        "status": status,
        "preference": state.constraints.preference,
        "constraints_applied": state.constraints.to_constraints_applied_dict(),
        "routes": serialized_routes,
        "recommended_route_id": recommended_id,
        "attempts": max(0, min(state.attempts, MAX_ATTEMPTS)),
        "max_attempts": MAX_ATTEMPTS,
        "explanation": explanation.strip() or "Navigation planning completed.",
    }

    if state.rejected_routes:
        payload["rejected_routes"] = [rej.to_result_dict() for rej in state.rejected_routes]

    if status != "ok" and shortfall is not None:
        payload["shortfall"] = shortfall.model_dump()

    validate_result_schema(payload, schema_path=schema_path)
    return payload
