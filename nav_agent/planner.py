"""LLM-driven navigation planning loop with bounded retries and deterministic tool execution."""

from __future__ import annotations

import json
from typing import Any

from nav_agent.config import MAX_ATTEMPTS, MAX_ROUTES, MAX_TOOL_RETRIES
from nav_agent.llm import BaseLLMClient
from nav_agent.logger import JsonLineLogger
from nav_agent.state import AgentState
from nav_agent.tools import TOOL_DEFINITIONS, ToolRegistry


class ToolExecutionError(RuntimeError):
    """Raised when a deterministic tool fails and exceeds bounded retries."""


SYSTEM_PROMPT = """You are PathPilot AI, an autonomous 3D navigation planning agent.
You must interpret the user's request, select deterministic tools, handle invalid routes by retrying other strategies, and recommend the best valid route.

CRITICAL RULES:
1. NEVER invent, guess, or write route waypoints yourself. Routes come ONLY from `generate_routes`.
2. First, if the user's request changes constraints (preference, max_altitude, max_distance, clearance, or references another case's obstacles like "case B"), call `update_constraints`.
3. Call `check_feasibility` to verify whether a valid route can exist. If `proven_infeasible` is true, stop searching and explain the infeasibility reason clearly.
4. Otherwise, call `generate_routes` with appropriate strategies (`direct`, `horizontal_detour`, `vertical_detour`, `clearance_maximizing`, `alternative_corridor`, `auto`), then ALWAYS call `validate_route` on the returned candidates.
5. Keep trying diverse strategies (within the 12-attempt limit) until you have 3 distinct valid routes (`distinct_valid_count >= 3`) or strategies are exhausted.
6. Call `rank_routes` once valid routes are collected to determine Rank 1..3.
7. Finally, write a concise recommendation explanation quoting the exact computed `length_m` and `min_clearance_m` metrics (and noting any rejected routes or shortfall).
"""


def _format_initial_user_message(state: AgentState) -> str:
    c = state.constraints
    obs_summary = [
        {"id": o.id, "min": list(o.min), "max": list(o.max)} for o in c.obstacles
    ]
    return json.dumps(
        {
            "request": state.request,
            "current_state": {
                "scene_id": c.scene_id,
                "bounds": {"min": list(c.bounds.min), "max": list(c.bounds.max)},
                "start": list(c.start),
                "goal": list(c.goal),
                "max_altitude": c.max_altitude,
                "max_distance": c.max_distance,
                "clearance": c.clearance,
                "preference": c.preference,
                "obstacles": obs_summary,
                "attempts_used": state.attempts,
                "max_attempts": state.max_attempts,
            },
        },
        ensure_ascii=False,
    )


def _compose_explanation(state: AgentState, llm_text: str | None) -> str:
    """Ensure the final explanation accurately quotes computed metrics or shortfall reason."""
    base = (llm_text or "").strip()
    if state.ranked_routes:
        top = state.ranked_routes[0]
        metric_summary = (
            f"Recommended route {top.id} (rank 1, preference={state.constraints.preference}): "
            f"length_m={top.length_m:.3f} m, min_clearance_m={top.min_clearance_m:.3f} m "
            f"across {len(state.ranked_routes)} distinct valid route(s)."
        )
        if not base:
            return metric_summary
        if f"{top.length_m:.3f}" not in base and f"{top.length_m}" not in base:
            return f"{base} {metric_summary}"
        return base

    if state.feasibility_result and state.feasibility_result.get("proven_infeasible"):
        reason = state.feasibility_result.get("reason") or "Scene is mathematically infeasible."
        return base if base and reason in base else f"{base} {reason}".strip()

    if base:
        return base
    return (
        f"No valid route found within {state.attempts} planning attempt(s) "
        f"(max_attempts={state.max_attempts})."
    )


class NavigationPlanner:
    """Executes the LLM-driven tool-calling loop with bounded retries."""

    def __init__(
        self,
        llm_client: BaseLLMClient,
        registry: ToolRegistry,
        logger: JsonLineLogger,
        max_tool_retries: int = MAX_TOOL_RETRIES,
        max_llm_turns: int = 24,
    ) -> None:
        self.llm = llm_client
        self.registry = registry
        self.logger = logger
        self.max_tool_retries = max_tool_retries
        self.max_llm_turns = max_llm_turns

    def _execute_with_retry(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        """Run a deterministic tool with bounded retries (up to max_tool_retries)."""
        last_exc: Exception | None = None
        for retry_idx in range(0, self.max_tool_retries + 1):
            try:
                self.logger.log(
                    "tool_call",
                    tool=tool_name,
                    arguments=arguments,
                    attempt=self.registry.state.attempts,
                    retry=retry_idx,
                )
                return self.registry.execute(tool_name, arguments)
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
                if retry_idx < self.max_tool_retries:
                    self.registry.state.tool_retries += 1
                    self.logger.log(
                        "tool_retry",
                        tool=tool_name,
                        retry=retry_idx + 1,
                        max_retries=self.max_tool_retries,
                        error=str(exc),
                    )
                else:
                    self.logger.log(
                        "tool_failure",
                        tool=tool_name,
                        retries_exhausted=self.max_tool_retries,
                        error=str(exc),
                    )
        raise ToolExecutionError(
            f"Tool '{tool_name}' failed after {self.max_tool_retries} retry attempt(s): {last_exc}"
        )

    def run(self, state: AgentState) -> str:
        """Run the planning loop until completion, infeasibility, or attempt budget exhaustion."""
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": _format_initial_user_message(state)},
        ]

        final_text: str | None = None
        nudges_sent = 0

        for turn in range(1, self.max_llm_turns + 1):
            response = self.llm.chat(messages, TOOL_DEFINITIONS)
            self.logger.log(
                "llm_turn",
                turn=turn,
                tool_calls=[{"name": tc.name, "arguments": tc.arguments} for tc in response.tool_calls],
                has_content=bool(response.content),
            )
            messages.append(
                response.raw_message
                or {
                    "role": "assistant",
                    "content": response.content or "",
                    "tool_calls": [
                        {
                            "id": tc.id,
                            "type": "function",
                            "function": {"name": tc.name, "arguments": json.dumps(tc.arguments)},
                        }
                        for tc in response.tool_calls
                    ],
                }
            )

            if not response.tool_calls:
                # If pending candidates exist or valid routes exist without ranking, prompt LLM to finish properly.
                if (
                    (state.pending_candidates or (state.valid_routes and not state.ranked_routes))
                    and nudges_sent < 2
                ):
                    nudges_sent += 1
                    messages.append(
                        {
                            "role": "user",
                            "content": (
                                "Before finalizing, call `validate_route` on any pending candidates "
                                "and call `rank_routes` to rank the valid routes."
                            ),
                        }
                    )
                    continue
                final_text = response.content
                break

            for tc in response.tool_calls:
                if tc.name == "generate_routes" and state.attempts >= MAX_ATTEMPTS:
                    tool_output: dict[str, Any] = {
                        "attempt": state.attempts,
                        "max_attempts": MAX_ATTEMPTS,
                        "budget_exhausted": True,
                        "candidates": [],
                    }
                else:
                    tool_output = self._execute_with_retry(tc.name, tc.arguments)

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.id,
                        "name": tc.name,
                        "content": json.dumps(tool_output, ensure_ascii=False),
                    }
                )

        # Safety synchronization: if LLM left valid routes unranked (without bypassing validation), rank them.
        if state.valid_routes and not state.ranked_routes:
            self._execute_with_retry("rank_routes", {})

        # Ensure feasibility check ran if zero valid routes were found so proven infeasibility is never missed.
        if not state.ranked_routes and not state.feasibility_checked:
            self._execute_with_retry("check_feasibility", {})

        explanation = _compose_explanation(state, final_text)
        self.logger.log(
            "final_recommendation",
            recommended_route_id=state.recommended_route_id,
            routes_count=len(state.ranked_routes),
            attempts=state.attempts,
            tool_retries=state.tool_retries,
            explanation=explanation,
        )
        return explanation
