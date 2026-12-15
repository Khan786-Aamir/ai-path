"""Tests for malformed scene inputs and graceful error JSON output."""

from __future__ import annotations

import json
from pathlib import Path

import run
from nav_agent.agent import NavigationAgent


def test_invalid_json_and_missing_fields_return_error_result(
    test_config, stub_llm, schema_checker, tmp_path: Path
) -> None:
    agent = NavigationAgent(config=test_config, llm_client=stub_llm)

    # 1. Corrupt JSON syntax
    bad_json = tmp_path / "corrupt.json"
    bad_json.write_text("{not valid json", encoding="utf-8")
    r1 = agent.run(scene_path=bad_json, request="Find routes.", out_path=tmp_path / "err1.json")
    schema_checker(r1)
    assert r1["status"] == "error"
    assert r1["constraints_applied"] is None
    assert r1["error"]["code"] == "MALFORMED_INPUT"

    # 2. Inverted bounds (min > max)
    bad_bounds = {
        "id": "BAD_BOUNDS",
        "bounds": {"min": [10, 0, 0], "max": [0, 10, 10]},
        "start": [1, 5, 2],
        "goal": [9, 5, 2],
        "max_altitude": 9,
        "max_distance": 30,
        "clearance": 0.5,
        "obstacles": [],
        "preference": "shortest",
    }
    p2 = tmp_path / "bad_bounds.json"
    p2.write_text(json.dumps(bad_bounds), encoding="utf-8")
    r2 = agent.run(scene_path=p2, request="Find routes.", out_path=tmp_path / "err2.json")
    schema_checker(r2)
    assert r2["status"] == "error"
    assert r2["error"]["code"] == "MALFORMED_INPUT"
    assert r2["scene_id"] == "BAD_BOUNDS"


def test_cli_exits_zero_on_missing_scene_and_writes_error_json(
    monkeypatch, schema_checker, tmp_path: Path
) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "stub")
    monkeypatch.setenv("PATHPILOT_LOGS_DIR", str(tmp_path / "logs"))
    out_file = tmp_path / "cli_err.json"

    exit_code = run.main(
        [
            "--scene",
            str(tmp_path / "does_not_exist.json"),
            "--request",
            "Find routes.",
            "--out",
            str(out_file),
        ]
    )
    assert exit_code == 0
    assert out_file.is_file()
    payload = json.loads(out_file.read_text(encoding="utf-8"))
    schema_checker(payload)
    assert payload["status"] == "error"
    assert payload["error"]["code"] == "MALFORMED_INPUT"
