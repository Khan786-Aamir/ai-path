"""Tests for invalid route rejection and self-correction retries."""

from __future__ import annotations

from pathlib import Path

from nav_agent.agent import NavigationAgent
from nav_agent.llm import LLMResponse, ToolCall
from tests.stub_llm import ScriptedStubLLM


def test_invalid_direct_route_rejected_and_retried(
    test_config, schema_checker, case_a_path: Path, tmp_path: Path
) -> None:
    # Scripted LLM first attempts direct route (invalid), validates it (rejected), then retries detours.
    scripted = ScriptedStubLLM(
        [
            LLMResponse(
                tool_calls=[
                    ToolCall(
                        id="c1",
                        name="generate_routes",
                        arguments={"strategy": "direct", "num_candidates": 1},
                    )
                ]
            ),
            LLMResponse(tool_calls=[ToolCall(id="c2", name="validate_route", arguments={})]),
            LLMResponse(
                tool_calls=[
                    ToolCall(
                        id="c3",
                        name="generate_routes",
                        arguments={"strategy": "horizontal_detour", "num_candidates": 5},
                    )
                ]
            ),
            LLMResponse(tool_calls=[ToolCall(id="c4", name="validate_route", arguments={})]),
            LLMResponse(
                tool_calls=[
                    ToolCall(
                        id="c5",
                        name="generate_routes",
                        arguments={"strategy": "vertical_detour", "num_candidates": 5},
                    )
                ]
            ),
            LLMResponse(tool_calls=[ToolCall(id="c6", name="validate_route", arguments={})]),
            LLMResponse(tool_calls=[ToolCall(id="c7", name="rank_routes", arguments={})]),
            LLMResponse(
                content="Direct route was rejected due to obstacle_clearance; 3 valid detour routes ranked."
            ),
        ]
    )

    agent = NavigationAgent(config=test_config, llm_client=scripted)
    result = agent.run(
        scene_path=case_a_path,
        request="Find three routes and recommend the shortest.",
        out_path=tmp_path / "result_retry.json",
    )

    schema_checker(result)
    assert result["status"] == "ok"
    assert result["attempts"] == 3
    assert len(result["routes"]) == 3
    assert "rejected_routes" in result
    assert len(result["rejected_routes"]) >= 1
    assert result["rejected_routes"][0]["failed_checks"] == ["obstacle_clearance"]
    # Honesty rule: rejected direct route must never appear in valid routes
    for valid_route in result["routes"]:
        assert valid_route["validation"]["status"] == "valid"
        assert len(valid_route["waypoints"]) > 2
