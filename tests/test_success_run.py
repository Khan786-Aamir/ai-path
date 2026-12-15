"""Tests for successful route generation, ranking tie-breaks, and multi-turn sessions."""

from __future__ import annotations

import json
from pathlib import Path

from nav_agent.agent import NavigationAgent
from nav_agent.geometry import routes_are_distinct
from nav_agent.ranking import rank_valid_routes
from nav_agent.state import Route, RouteValidation, ValidationChecks
from tests.stub_llm import OfflineRuleBasedStubLLM


def test_case_a_successful_run(test_config, stub_llm, schema_checker, case_a_path: Path, tmp_path: Path) -> None:
    out_file = tmp_path / "result_A.json"
    agent = NavigationAgent(config=test_config, llm_client=stub_llm)
    result = agent.run(
        scene_path=case_a_path,
        request="Find three routes and recommend the shortest.",
        out_path=out_file,
    )

    schema_checker(result)
    assert out_file.is_file()
    assert result["status"] == "ok"
    assert result["preference"] == "shortest"
    assert len(result["routes"]) == 3
    assert result["recommended_route_id"] == result["routes"][0]["id"]
    assert 1 <= result["attempts"] <= 12

    # Ensure all 3 routes are mutually distinct (>= 1.5 m)
    routes = result["routes"]
    for i in range(len(routes)):
        for j in range(i + 1, len(routes)):
            assert routes_are_distinct(routes[i]["waypoints"], routes[j]["waypoints"], threshold_m=1.5)

    # Ensure lengths are sorted ascending for shortest preference
    lengths = [r["length_m"] for r in routes]
    assert lengths == sorted(lengths)

    # Ensure JSON line logs were created with tool calls & recommendation
    log_files = list(test_config.logs_dir.glob("*.jsonl"))
    assert len(log_files) == 1
    events = [json.loads(line) for line in log_files[0].read_text(encoding="utf-8").splitlines() if line.strip()]
    event_names = {ev["event"] for ev in events}
    assert {"tool_call", "validation_result", "ranking_decision", "final_recommendation"}.issubset(event_names)


def test_session_replan_case_b_and_greatest_clearance(
    test_config, schema_checker, case_a_path: Path, tmp_path: Path
) -> None:
    session_file = tmp_path / "session.json"
    agent = NavigationAgent(config=test_config, llm_client=OfflineRuleBasedStubLLM())

    # Turn 1: Case A
    res_a = agent.run(
        scene_path=case_a_path,
        request="Find three routes and recommend the shortest.",
        out_path=tmp_path / "result_A.json",
        session_path=session_file,
    )
    schema_checker(res_a)
    assert res_a["status"] == "ok"
    assert session_file.is_file()

    # Turn 2: Switch to Case B obstacles and limit altitude to 4 m
    res_b = agent.run(
        scene_path=case_a_path,
        request="Use case B obstacles and limit altitude to 4 m.",
        out_path=tmp_path / "result_B.json",
        session_path=session_file,
    )
    schema_checker(res_b)
    assert res_b["status"] == "ok"
    assert res_b["constraints_applied"]["max_altitude"] == 4.0
    assert res_b["constraints_applied"]["obstacle_ids"] == ["O1", "O2"]
    assert res_b["constraints_applied"]["max_distance"] == 30.0
    assert res_b["constraints_applied"]["clearance"] == 0.5
    assert res_b["preference"] == "shortest"
    for route in res_b["routes"]:
        assert all(pt[2] <= 4.0 + 1e-6 for pt in route["waypoints"])

    # Turn 3: Switch preference to greatest clearance while retaining Case B constraints
    res_b_clr = agent.run(
        scene_path=case_a_path,
        request="Now find the route with the greatest clearance among the feasible routes.",
        out_path=tmp_path / "result_B_clearance.json",
        session_path=session_file,
    )
    schema_checker(res_b_clr)
    assert res_b_clr["status"] == "ok"
    assert res_b_clr["preference"] == "clearance"
    assert res_b_clr["constraints_applied"]["max_altitude"] == 4.0
    assert res_b_clr["constraints_applied"]["obstacle_ids"] == ["O1", "O2"]
    clearances = [r["min_clearance_m"] for r in res_b_clr["routes"]]
    assert clearances[0] >= clearances[1] >= clearances[2]
    assert clearances[0] > 1.5


def test_ranking_tie_breakers() -> None:
    valid = RouteValidation(
        status="valid",
        checks=ValidationChecks(obstacle_clearance=True, bounds=True, altitude=True, distance=True),
    )
    # Within 0.001 m tie -> higher clearance wins -> fewer waypoints -> lexicographic
    r_a = Route(
        id="A",
        waypoints=[(0.0, 0.0, 0.0), (5.0, 8.0, 0.0), (10.0, 0.0, 0.0)],
        length_m=10.000,
        min_clearance_m=1.0,
        validation=valid,
    )
    r_b = Route(
        id="B",
        waypoints=[(0.0, 0.0, 0.0), (5.0, -8.0, 0.0), (10.0, 0.0, 0.0)],
        length_m=10.001,
        min_clearance_m=1.2,
        validation=valid,
    )
    r_c = Route(
        id="C",
        waypoints=[(0.0, 0.0, 0.0), (3.0, 2.0, 0.0), (7.0, 2.0, 0.0), (10.0, 0.0, 0.0)],
        length_m=10.001,
        min_clearance_m=1.2,
        validation=valid,
    )
    ranked = rank_valid_routes([r_a, r_c, r_b], preference="shortest")
    assert len(ranked) == 3
    # B has 1.2 clearance & 3 waypoints (vs C's 4 waypoints) -> B is rank 1, C is rank 2, A is rank 3
    assert ranked[0].waypoints == r_b.waypoints
    assert ranked[1].waypoints == r_c.waypoints
    assert ranked[2].waypoints == r_a.waypoints
