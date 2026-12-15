"""Tests for simulated tool failures and bounded retry recovery."""

from __future__ import annotations

import json
from pathlib import Path

from nav_agent.agent import NavigationAgent
from nav_agent.tools import ToolRegistry
from tests.stub_llm import OfflineRuleBasedStubLLM


def test_transient_tool_failure_recovers_within_3_retries(
    monkeypatch, test_config, schema_checker, case_a_path: Path, tmp_path: Path
) -> None:
    original_execute = ToolRegistry.execute
    fail_budget = {"generate_routes": 2}

    def flaky_execute(self: ToolRegistry, name: str, arguments: dict):
        if name == "generate_routes" and fail_budget["generate_routes"] > 0:
            fail_budget["generate_routes"] -= 1
            raise RuntimeError("Simulated transient planner glitch")
        return original_execute(self, name, arguments)

    monkeypatch.setattr(ToolRegistry, "execute", flaky_execute)

    agent = NavigationAgent(config=test_config, llm_client=OfflineRuleBasedStubLLM())
    result = agent.run(
        scene_path=case_a_path,
        request="Find three routes and recommend the shortest.",
        out_path=tmp_path / "recovered.json",
    )

    schema_checker(result)
    assert result["status"] == "ok"
    assert len(result["routes"]) == 3

    # Verify retries were logged in JSONL log
    log_file = next(test_config.logs_dir.glob("*.jsonl"))
    events = [json.loads(line) for line in log_file.read_text(encoding="utf-8").splitlines() if line.strip()]
    retry_events = [ev for ev in events if ev["event"] == "tool_retry"]
    assert len(retry_events) == 2


def test_persistent_tool_failure_stops_after_3_retries_with_error_json(
    monkeypatch, test_config, schema_checker, case_a_path: Path, tmp_path: Path
) -> None:
    call_counter = {"count": 0}
    original_execute = ToolRegistry.execute

    def broken_execute(self: ToolRegistry, name: str, arguments: dict):
        if name == "generate_routes":
            call_counter["count"] += 1
            raise RuntimeError("Simulated permanent tool crash")
        return original_execute(self, name, arguments)

    monkeypatch.setattr(ToolRegistry, "execute", broken_execute)

    agent = NavigationAgent(config=test_config, llm_client=OfflineRuleBasedStubLLM())
    result = agent.run(
        scene_path=case_a_path,
        request="Find three routes and recommend the shortest.",
        out_path=tmp_path / "tool_err.json",
    )

    schema_checker(result)
    assert result["status"] == "error"
    assert result["error"]["code"] == "TOOL_FAILURE"
    # 1 initial call + 3 bounded retries = 4 total invocations
    assert call_counter["count"] == 4
