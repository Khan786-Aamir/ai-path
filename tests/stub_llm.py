"""Offline stub LLM implementations for deterministic testing and offline runs."""

from __future__ import annotations

import json
import re
from typing import Any

from nav_agent.llm import BaseLLMClient, LLMResponse, ToolCall


def parse_nl_constraint_updates(request: str) -> dict[str, Any]:
    """Extract constraint updates from a natural-language navigation request."""
    updates: dict[str, Any] = {}
    lowered = request.lower()

    case_match = re.search(r"\bcase\s+([a-z0-9_]+)\b", lowered)
    if case_match and ("obstacle" in lowered or "use case" in lowered):
        updates["case_name"] = case_match.group(1)

    alt_match = re.search(
        r"\b(?:limit\s+altitude\s+to|altitude\s*(?:cap|limit|to|of|=)?)\s*(\d+(?:\.\d+)?)\s*m?\b",
        lowered,
    )
    if alt_match:
        updates["max_altitude"] = float(alt_match.group(1))

    dist_match = re.search(
        r"\b(?:limit\s+distance\s+to|(?:max(?:imum)?\s*)?distance\s*(?:cap|limit|to|of|=)?)\s*(\d+(?:\.\d+)?)\s*m?\b",
        lowered,
    )
    if dist_match:
        updates["max_distance"] = float(dist_match.group(1))

    clr_match = re.search(
        r"\b(?:min(?:imum)?\s*)?clearance\s*(?:to|of|at\s+least|=)\s*(\d+(?:\.\d+)?)\s*m?\b",
        lowered,
    )
    if clr_match:
        updates["clearance"] = float(clr_match.group(1))

    if any(phrase in lowered for phrase in ("greatest clearance", "maximum clearance", "max clearance", "highest clearance", "safest")):
        updates["preference"] = "clearance"
    elif "shortest" in lowered:
        updates["preference"] = "shortest"

    return updates


class OfflineRuleBasedStubLLM(BaseLLMClient):
    """Stateful rule-based stub LLM emitting standard OpenAI-style tool calls."""

    def __init__(self) -> None:
        self._seq = 0

    def _next_id(self) -> str:
        self._seq += 1
        return f"stub_call_{self._seq}"

    def chat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        # Parse initial state & request from user message
        user_payload: dict[str, Any] = {}
        for msg in messages:
            if msg.get("role") == "user":
                try:
                    user_payload = json.loads(msg["content"])
                    break
                except (json.JSONDecodeError, TypeError):
                    pass

        request_text = str(user_payload.get("request", ""))
        initial_state = user_payload.get("current_state", {})
        preference = initial_state.get("preference", "shortest")

        tool_history: list[tuple[str, dict[str, Any]]] = []
        for msg in messages:
            if msg.get("role") == "tool":
                try:
                    parsed = json.loads(msg["content"])
                except (json.JSONDecodeError, TypeError):
                    parsed = {}
                tool_history.append((str(msg.get("name", "")), parsed))

        called_names = [name for name, _ in tool_history]

        # 1. Apply constraint updates from natural language if needed
        if "update_constraints" not in called_names:
            updates = parse_nl_constraint_updates(request_text)
            if updates:
                if "preference" in updates:
                    preference = updates["preference"]
                return LLMResponse(
                    tool_calls=[
                        ToolCall(id=self._next_id(), name="update_constraints", arguments=updates)
                    ]
                )

        # Keep track of active preference if updated
        for name, res in tool_history:
            if name == "update_constraints" and res.get("preference"):
                preference = res["preference"]

        # 2. Check mathematical feasibility before spending route generation budget
        if "check_feasibility" not in called_names:
            return LLMResponse(
                tool_calls=[ToolCall(id=self._next_id(), name="check_feasibility", arguments={})]
            )

        feas_results = [res for name, res in tool_history if name == "check_feasibility"]
        if feas_results and feas_results[-1].get("proven_infeasible"):
            reason = feas_results[-1].get("reason", "Scene is infeasible.")
            return LLMResponse(content=f"No feasible route exists: {reason}")

        # 3. Validate any newly generated candidates
        last_gen_idx = max((i for i, (n, _) in enumerate(tool_history) if n == "generate_routes"), default=-1)
        last_val_idx = max((i for i, (n, _) in enumerate(tool_history) if n == "validate_route"), default=-1)
        if last_gen_idx > last_val_idx:
            _, gen_res = tool_history[last_gen_idx]
            if gen_res.get("candidates"):
                return LLMResponse(
                    tool_calls=[ToolCall(id=self._next_id(), name="validate_route", arguments={})]
                )

        # 4. Determine current distinct valid route count and strategies already tried
        distinct_count = 0
        if last_val_idx >= 0:
            distinct_count = int(tool_history[last_val_idx][1].get("distinct_valid_count", 0))

        gen_results = [res for name, res in tool_history if name == "generate_routes"]
        attempts_used = int(gen_results[-1].get("attempt", 0)) if gen_results else 0
        budget_exhausted = bool(gen_results[-1].get("budget_exhausted", False)) if gen_results else False
        tried_strategies = [res.get("strategy") for res in gen_results if res.get("strategy")]

        if preference == "clearance":
            strategy_plan = [
                "direct",
                "clearance_maximizing",
                "horizontal_detour",
                "vertical_detour",
                "alternative_corridor",
                "auto",
            ]
        else:
            strategy_plan = [
                "direct",
                "horizontal_detour",
                "vertical_detour",
                "alternative_corridor",
                "clearance_maximizing",
                "auto",
            ]

        if distinct_count < 3 and not budget_exhausted and attempts_used < 12:
            remaining = [s for s in strategy_plan if s not in tried_strategies]
            if remaining:
                next_strat = remaining[0]
                num_cands = 1 if next_strat == "direct" else 6
                return LLMResponse(
                    tool_calls=[
                        ToolCall(
                            id=self._next_id(),
                            name="generate_routes",
                            arguments={"strategy": next_strat, "num_candidates": num_cands},
                        )
                    ]
                )

        # 5. Rank valid routes once generation/validation finishes
        last_rank_idx = max((i for i, (n, _) in enumerate(tool_history) if n == "rank_routes"), default=-1)
        if last_rank_idx < last_val_idx or (last_rank_idx == -1 and distinct_count > 0):
            return LLMResponse(
                tool_calls=[ToolCall(id=self._next_id(), name="rank_routes", arguments={})]
            )

        # 6. Compose final natural-language recommendation using computed metrics
        rank_results = [res for name, res in tool_history if name == "rank_routes"]
        if rank_results and rank_results[-1].get("ranked_routes"):
            ranked = rank_results[-1]["ranked_routes"]
            top = ranked[0]
            rejected_count = sum(
                1
                for n, r in tool_history
                if n == "validate_route"
                for item in r.get("validated", [])
                if item.get("status") == "invalid"
            )
            rej_note = (
                f" Rejected {rejected_count} invalid candidate route(s) during validation."
                if rejected_count
                else ""
            )
            return LLMResponse(
                content=(
                    f"Recommended route {top['id']} (rank 1, preference={preference}): "
                    f"length_m={top['length_m']:.3f} m, min_clearance_m={top['min_clearance_m']:.3f} m "
                    f"out of {len(ranked)} distinct valid route(s).{rej_note}"
                )
            )

        return LLMResponse(
            content=f"Search completed after {attempts_used} attempt(s) with no valid route found."
        )


class ScriptedStubLLM(BaseLLMClient):
    """Test helper stub LLM that replays a predetermined sequence of LLMResponse objects."""

    def __init__(self, responses: list[LLMResponse]) -> None:
        self._responses = list(responses)
        self.calls: list[list[dict[str, Any]]] = []

    def chat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        self.calls.append(messages)
        if not self._responses:
            return LLMResponse(content="Done.")
        return self._responses.pop(0)
