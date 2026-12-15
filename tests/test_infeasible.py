"""Tests for mathematically proven infeasible scenes and search budget exhaustion."""

from __future__ import annotations

import json
from pathlib import Path

from nav_agent.agent import NavigationAgent
from nav_agent.llm import LLMResponse, ToolCall
from tests.stub_llm import OfflineRuleBasedStubLLM, ScriptedStubLLM


def test_case_c_wall_proven_infeasible(
    test_config, schema_checker, case_c_path: Path, tmp_path: Path
) -> None:
    agent = NavigationAgent(config=test_config, llm_client=OfflineRuleBasedStubLLM())
    result = agent.run(
        scene_path=case_c_path,
        request="Find three routes and recommend the shortest.",
        out_path=tmp_path / "result_C.json",
    )

    schema_checker(result)
    assert result["status"] == "infeasible"
    assert result["routes"] == []
    assert result["recommended_route_id"] is None
    assert result["shortfall"]["kind"] == "proven"
    assert result["shortfall"]["code"] == "WALL_SEPARATES_START_GOAL"


def test_start_inside_obstacle_and_distance_limit_infeasible(
    test_config, schema_checker, tmp_path: Path
) -> None:
    # Start inside obstacle clearance zone
    scene_start_bad = {
        "id": "S_BAD",
        "bounds": {"min": [0, 0, 0], "max": [10, 10, 10]},
        "start": [4.1, 5.0, 2.0],
        "goal": [9.0, 5.0, 2.0],
        "max_altitude": 9.0,
        "max_distance": 30.0,
        "clearance": 0.5,
        "obstacles": [{"id": "O1", "min": [4, 3, 0], "max": [6, 7, 5]}],
        "preference": "shortest",
    }
    p1 = tmp_path / "start_bad.json"
    p1.write_text(json.dumps(scene_start_bad), encoding="utf-8")

    agent = NavigationAgent(config=test_config, llm_client=OfflineRuleBasedStubLLM())
    r1 = agent.run(scene_path=p1, request="Find routes.", out_path=tmp_path / "r1.json")
    schema_checker(r1)
    assert r1["status"] == "infeasible"
    assert r1["shortfall"]["kind"] == "proven"
    assert r1["shortfall"]["code"] == "START_OR_GOAL_INVALID"

    # Distance limit shorter than Euclidean straight-line distance
    scene_dist_bad = {
        "id": "D_BAD",
        "bounds": {"min": [0, 0, 0], "max": [10, 10, 10]},
        "start": [1.0, 5.0, 2.0],
        "goal": [9.0, 5.0, 2.0],
        "max_altitude": 9.0,
        "max_distance": 5.0,
        "clearance": 0.5,
        "obstacles": [],
        "preference": "shortest",
    }
    p2 = tmp_path / "dist_bad.json"
    p2.write_text(json.dumps(scene_dist_bad), encoding="utf-8")

    r2 = agent.run(scene_path=p2, request="Find routes.", out_path=tmp_path / "r2.json")
    schema_checker(r2)
    assert r2["status"] == "infeasible"
    assert r2["shortfall"]["kind"] == "proven"
    assert r2["shortfall"]["code"] == "DISTANCE_LIMIT"


def test_budget_exhausted_without_proof_reports_not_found(
    test_config, schema_checker, case_a_path: Path, tmp_path: Path
) -> None:
    # Force LLM to spend all 12 attempts on invalid direct route and skip check_feasibility;
    # scene A is actually feasible, so check_feasibility does not prove infeasibility -> not_found!
    calls: list[LLMResponse] = []
    for i in range(12):
        calls.append(
            LLMResponse(
                tool_calls=[
                    ToolCall(
                        id=f"g_{i}",
                        name="generate_routes",
                        arguments={"strategy": "direct", "num_candidates": 1},
                    )
                ]
            )
        )
        calls.append(LLMResponse(tool_calls=[ToolCall(id=f"v_{i}", name="validate_route", arguments={})]))
    calls.append(LLMResponse(content="Attempt budget exhausted without finding a valid route."))

    agent = NavigationAgent(config=test_config, llm_client=ScriptedStubLLM(calls))
    res = agent.run(scene_path=case_a_path, request="Find routes.", out_path=tmp_path / "not_found.json")
    schema_checker(res)
    assert res["status"] == "not_found"
    assert res["attempts"] == 12
    assert res["routes"] == []
    assert res["shortfall"]["kind"] == "budget_exhausted"
    assert res["shortfall"]["code"] == "SEARCH_BUDGET_EXHAUSTED"
